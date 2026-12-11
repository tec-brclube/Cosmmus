import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type EnvioConfirmacao } from '@cosmmus/db';
import {
  FORMULARIOS,
  formularioDoProtocolo,
  tipoDoProtocolo,
  type ConfirmacaoFormulario,
  type ConfirmacaoRecebida,
  type EnvioConfirmacaoResumo,
  type PainelConfirmacoes,
} from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { WhatsappWebService } from '../whatsapp-web/whatsapp-web.service';
import { mascararTelefone, normalizarTelefoneBR } from '../whatsapp-web/whatsapp-web.regras';
import { MensagensService } from './mensagens.service';
import { lerLimites, limiteEstourado, type LimitesConfirmacao } from './confirmacoes.regras';

const HORA_MS = 60 * 60_000;
const DIA_MS = 24 * HORA_MS;

/**
 * Recebe os pedidos de confirmação e põe na fila (`EnvioConfirmacao` com status
 * PENDENTE). Quem manda é o `FilaConfirmacaoService`, uma por vez.
 *
 * Enfileirar em vez de mandar na hora é o padrão do ERP (W3): o site recebe a
 * resposta em milissegundos, o ritmo de envio fica sob controle, e se o número
 * estiver caído a confirmação espera ele voltar.
 */
@Injectable()
export class ConfirmacoesService {
  private readonly logger = new Logger(ConfirmacoesService.name);
  private readonly limites: LimitesConfirmacao;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly whatsapp: WhatsappWebService,
    private readonly mensagens: MensagensService,
    config: ConfigService,
  ) {
    this.limites = lerLimites((nome) => config.get<string>(nome));
  }

  /**
   * Formulário concluído no site. Um protocolo, uma confirmação: o segundo
   * pedido do mesmo protocolo não enfileira nada (a não ser que o primeiro
   * tenha falhado).
   */
  async confirmar(dto: ConfirmacaoFormulario, ip: string): Promise<ConfirmacaoRecebida> {
    // O schema já recusou protocolo desconhecido.
    const formulario = formularioDoProtocolo(dto.protocolo)!;
    const destino = normalizarTelefoneBR(dto.telefone);
    if (!destino) throw new BadRequestException('Telefone inválido.');

    const existente = await this.prisma.envioConfirmacao.findUnique({ where: { protocolo: dto.protocolo } });
    if (existente && existente.status !== 'FALHOU') return { repetido: true };

    const ipHash = this.crypto.resumo(ip);
    const recusa = limiteEstourado(await this.contagem(ipHash, destino), this.limites);
    if (recusa) {
      this.logger.warn(`Confirmação ${dto.protocolo} recusada: ${recusa}`);
      throw new HttpException(recusa, HttpStatus.TOO_MANY_REQUESTS);
    }

    // A trava de testes já decide aqui: o envio bloqueado fica na trilha como FALHOU,
    // com o motivo, e não ocupa a fila.
    const trava = this.whatsapp.checarDestino(destino);
    const dados = {
      origem: 'FORMULARIO' as const,
      formulario,
      destinoTelefone: destino,
      // O texto vai pronto para a fila: editar a mensagem depois não muda o que já entrou.
      texto: await this.mensagens.montar(tipoDoProtocolo(dto.protocolo)!, { formulario, protocolo: dto.protocolo, nome: dto.nome }),
      ipHash,
      status: trava.ok ? ('PENDENTE' as const) : ('FALHOU' as const),
      erroMotivo: trava.ok ? null : trava.motivo,
    };

    try {
      if (existente) {
        await this.prisma.envioConfirmacao.update({
          where: { id: existente.id },
          data: { ...dados, ...deVoltaAFila(), criadoEm: new Date() },
        });
      } else {
        await this.prisma.envioConfirmacao.create({ data: { ...dados, protocolo: dto.protocolo } });
      }
    } catch (err) {
      // Dois pedidos do mesmo protocolo ao mesmo tempo: o segundo perde na unicidade.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { repetido: true };
      throw err;
    }
    if (!trava.ok) this.logger.warn(`Confirmação ${dto.protocolo} não será enviada: ${trava.motivo}`);
    return { repetido: false };
  }

  /**
   * Botão "Reenviar" do painel, numa confirmação que falhou: volta à fila do
   * zero (tentativas e validade). A trava de testes é conferida de novo.
   */
  async reenviar(id: string): Promise<EnvioConfirmacaoResumo> {
    const envio = await this.prisma.envioConfirmacao.findUnique({ where: { id } });
    if (!envio) throw new NotFoundException('Envio não encontrado.');
    if (envio.status !== 'FALHOU') throw new ConflictException('Só dá para reenviar uma confirmação que falhou.');
    const trava = this.whatsapp.checarDestino(envio.destinoTelefone);
    if (!trava.ok) throw new BadRequestException(trava.motivo);
    const atualizado = await this.prisma.envioConfirmacao.update({
      where: { id },
      data: { status: 'PENDENTE', erroMotivo: null, ...deVoltaAFila() },
    });
    this.logger.log(`Confirmação ${envio.protocolo ?? envio.id} reenviada pelo painel.`);
    return resumoEnvio(atualizado);
  }

  /**
   * Botão "Enviar teste" do painel: a mensagem do formulário escolhido (a que
   * está valendo), com um protocolo de exemplo, pela mesma fila.
   */
  async enviarTeste(telefone: string, tipo = 'DIAG'): Promise<EnvioConfirmacaoResumo> {
    if (!(tipo in FORMULARIOS)) throw new BadRequestException('Formulário desconhecido.');
    const destino = normalizarTelefoneBR(telefone);
    if (!destino) throw new BadRequestException('Telefone inválido. Informe com DDD.');
    const trava = this.whatsapp.checarDestino(destino);
    if (!trava.ok) throw new BadRequestException(trava.motivo);
    if (!this.whatsapp.conectada()) throw new ConflictException('O número não está conectado agora.');
    const envio = await this.prisma.envioConfirmacao.create({
      data: {
        origem: 'PAINEL',
        formulario: FORMULARIOS[tipo]!,
        destinoTelefone: destino,
        texto: await this.mensagens.montar(tipo, { formulario: FORMULARIOS[tipo]!, protocolo: protocoloDeExemplo(tipo) }),
      },
    });
    return resumoEnvio(envio);
  }

  async painel(): Promise<PainelConfirmacoes> {
    const envios = await this.prisma.envioConfirmacao.findMany({ orderBy: { criadoEm: 'desc' }, take: 50 });
    return { envios: envios.map(resumoEnvio) };
  }

  private async contagem(ipHash: string, destino: string) {
    const agora = Date.now();
    const ultimaHora = new Date(agora - HORA_MS);
    const base = { origem: 'FORMULARIO' as const };
    const [ipUltimaHora, telefoneUltimoDia, geralUltimaHora] = await Promise.all([
      this.prisma.envioConfirmacao.count({ where: { ...base, ipHash, criadoEm: { gte: ultimaHora } } }),
      this.prisma.envioConfirmacao.count({
        where: { ...base, destinoTelefone: destino, criadoEm: { gte: new Date(agora - DIA_MS) } },
      }),
      this.prisma.envioConfirmacao.count({ where: { ...base, criadoEm: { gte: ultimaHora } } }),
    ]);
    return { ipUltimaHora, telefoneUltimoDia, geralUltimaHora };
  }
}

/** O protocolo que aparece no teste e na prévia. */
export const protocoloDeExemplo = (tipo: string) => `${tipo}-20261211-A1B2`;

/** O que zera quando uma confirmação volta à fila (reenvio pelo painel, ou o site pedindo de novo depois de falhar). */
function deVoltaAFila() {
  return {
    tentativas: 0,
    proximaTentativaEm: null,
    enfileiradoEm: new Date(),
    idExterno: null,
    conexaoId: null,
    enviadoEm: null,
    entregueEm: null,
    lidoEm: null,
  };
}

export function resumoEnvio(e: EnvioConfirmacao): EnvioConfirmacaoResumo {
  return {
    id: e.id,
    origem: e.origem,
    formulario: e.formulario,
    protocolo: e.protocolo,
    destino: mascararTelefone(e.destinoTelefone),
    status: e.status,
    erroMotivo: e.erroMotivo,
    tentativas: e.tentativas,
    proximaTentativaEm: e.status === 'PENDENTE' ? (e.proximaTentativaEm?.toISOString() ?? null) : null,
    criadoEm: e.criadoEm.toISOString(),
  };
}
