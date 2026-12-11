import { HttpException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service';
import { WhatsappWebService, type OuvinteWhatsappWeb, type StatusDoNumero } from '../whatsapp-web/whatsapp-web.service';
import {
  classificarFalha,
  esperaNovaTentativaMs,
  INTERVALO_FILA_MS,
  MAX_TENTATIVAS,
  statusAvanca,
  VALIDADE_PENDENTE_MS,
} from './confirmacoes.regras';

/**
 * O worker da fila: a cada `INTERVALO_FILA_MS`, manda **uma** confirmação
 * pendente — a mais antiga. Mesmo desenho da fila do aviso de boleto do ERP
 * (`FilaEnvioWhatsappWebService`), sem as janelas de horário: confirmação de
 * formulário é resposta a quem acabou de preencher, sai na hora.
 *
 * - Número desconectado: a fila espera. Passou de `VALIDADE_PENDENTE_MS` desde
 *   que entrou na fila, a confirmação vira FALHOU com o motivo.
 * - Falha técnica no envio: volta à fila e tenta de novo mais tarde
 *   (`esperaNovaTentativaMs`), até `MAX_TENTATIVAS`. Recusa definitiva (sem
 *   WhatsApp, telefone inválido, trava de teste) vai direto a FALHOU.
 * - Tudo fica no Postgres: a API reiniciar ou cair não perde nada da fila.
 * - Roda só no processo com `WHATSAPP_WEB_ATIVO=true` — o único que tem o socket.
 * - Ouve o número: entrega e leitura voltam para a trilha.
 */
@Injectable()
export class FilaConfirmacaoService implements OnModuleInit, OuvinteWhatsappWeb {
  private readonly logger = new Logger(FilaConfirmacaoService.name);
  private processando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsapp: WhatsappWebService,
  ) {}

  onModuleInit(): void {
    this.whatsapp.registrarOuvinte(this);
  }

  @Interval(INTERVALO_FILA_MS)
  async tick(): Promise<void> {
    if (!this.whatsapp.ativoNesteServidor || this.processando) return;
    this.processando = true;
    try {
      await this.expirarAntigas();
      await this.enviarProxima();
    } catch (err) {
      this.logger.error(`Falha na fila de confirmações: ${(err as Error)?.message ?? err}`);
    } finally {
      this.processando = false;
    }
  }

  /** Manda a pendente mais antiga que já pode sair, se o número estiver de pé. Devolve se tentou alguma. */
  async enviarProxima(): Promise<boolean> {
    if (!this.whatsapp.conectada()) return false;
    const envio = await this.prisma.envioConfirmacao.findFirst({
      where: { status: 'PENDENTE', OR: [{ proximaTentativaEm: null }, { proximaTentativaEm: { lte: new Date() } }] },
      orderBy: { criadoEm: 'asc' },
    });
    if (!envio) return false;

    try {
      const { idExterno, conexaoId } = await this.whatsapp.enviarTexto(envio.destinoTelefone, envio.texto);
      await this.prisma.envioConfirmacao.update({
        where: { id: envio.id },
        data: { status: 'ENVIADA', idExterno, conexaoId, enviadoEm: new Date(), erroMotivo: null, proximaTentativaEm: null },
      });
      this.logger.log(`Confirmação ${envio.protocolo ?? envio.id} enviada.`);
    } catch (err) {
      await this.aoFalhar(envio, err);
    }
    return true;
  }

  private async aoFalhar(envio: { id: string; protocolo: string | null; tentativas: number }, err: unknown): Promise<void> {
    const nome = envio.protocolo ?? envio.id;
    const http = err instanceof HttpException ? err : null;
    const decisao = classificarFalha(http?.getStatus());

    if (decisao === 'esperar') {
      // O número caiu entre a checagem e o envio: fica como estava, sem gastar tentativa.
      this.logger.warn(`Confirmação ${nome} volta à fila: ${http!.message}`);
      return;
    }
    if (decisao === 'definitiva') {
      await this.prisma.envioConfirmacao.update({
        where: { id: envio.id },
        data: { status: 'FALHOU', erroMotivo: http!.message, proximaTentativaEm: null },
      });
      this.logger.warn(`Confirmação ${nome} recusada: ${http!.message}`);
      return;
    }

    // Falha técnica: o motivo vai inteiro para o log; para o painel, uma frase.
    const detalhe = http?.message ?? (err as Error)?.message ?? String(err);
    if (!http) this.logger.error(`Envio ${envio.id}: ${(err as Error)?.stack ?? err}`);
    const falhas = envio.tentativas + 1;
    const motivo = `Falha no envio (${detalhe.slice(0, 160)}).`;
    if (falhas >= MAX_TENTATIVAS) {
      await this.prisma.envioConfirmacao.update({
        where: { id: envio.id },
        data: { status: 'FALHOU', tentativas: falhas, proximaTentativaEm: null, erroMotivo: `${motivo} Desistiu depois de ${falhas} tentativas.` },
      });
      this.logger.warn(`Confirmação ${nome} falhou ${falhas} vezes; desistiu.`);
      return;
    }
    const espera = esperaNovaTentativaMs(falhas);
    await this.prisma.envioConfirmacao.update({
      where: { id: envio.id },
      data: { tentativas: falhas, proximaTentativaEm: new Date(Date.now() + espera), erroMotivo: motivo },
    });
    this.logger.warn(`Confirmação ${nome}: tentativa ${falhas} de ${MAX_TENTATIVAS} falhou; nova em ${espera / 1000}s.`);
  }

  private async expirarAntigas(): Promise<void> {
    const { count } = await this.prisma.envioConfirmacao.updateMany({
      where: { status: 'PENDENTE', enfileiradoEm: { lt: new Date(Date.now() - VALIDADE_PENDENTE_MS) } },
      data: {
        status: 'FALHOU',
        proximaTentativaEm: null,
        erroMotivo: `A confirmação ficou ${VALIDADE_PENDENTE_MS / 3_600_000} horas na fila sem conseguir sair (número desconectado ou falhando) e expirou.`,
      },
    });
    if (count) this.logger.warn(`${count} confirmação(ões) expiraram na fila.`);
  }

  /** Entrega/leitura avisada pelo WhatsApp → trilha. Só avança, nunca volta. */
  async aoAtualizarStatus({ idExterno, status }: StatusDoNumero): Promise<void> {
    const envio = await this.prisma.envioConfirmacao.findUnique({ where: { idExterno } });
    if (!envio || !statusAvanca(envio.status, status)) return;
    await this.prisma.envioConfirmacao.update({
      where: { idExterno },
      data: {
        status,
        ...(status === 'ENTREGUE' ? { entregueEm: new Date() } : {}),
        ...(status === 'LIDA' ? { lidoEm: new Date(), entregueEm: envio.entregueEm ?? new Date() } : {}),
        ...(status === 'FALHOU' ? { erroMotivo: 'O WhatsApp não entregou a mensagem.' } : {}),
      },
    });
  }
}
