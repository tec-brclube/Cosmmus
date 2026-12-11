import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  FORMULARIOS,
  MENSAGENS_PADRAO,
  TIPOS_FORMULARIO,
  montarMensagem,
  type DadosMensagem,
  type MensagemConfirmacaoResumo,
} from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';

/**
 * As mensagens de confirmação, uma por formulário (WhatsApp › Mensagens).
 *
 * O texto editado fica em `MensagemConfirmacao`; sem linha, vale o padrão do
 * shared. A montagem é a mesma do painel (`montarMensagem`), então a prévia é
 * o que sai.
 */
@Injectable()
export class MensagensService {
  private readonly logger = new Logger(MensagensService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listar(): Promise<MensagemConfirmacaoResumo[]> {
    const editadas = await this.prisma.mensagemConfirmacao.findMany({
      include: { atualizadoPor: { select: { nome: true } } },
    });
    const porTipo = new Map(editadas.map((m) => [m.tipo, m]));
    return TIPOS_FORMULARIO.map((tipo) => {
      const m = porTipo.get(tipo);
      const padrao = MENSAGENS_PADRAO[tipo]!;
      return {
        tipo,
        formulario: FORMULARIOS[tipo]!,
        texto: m?.texto ?? padrao,
        padrao,
        personalizada: !!m && m.texto !== padrao,
        atualizadoEm: m?.atualizadoEm.toISOString() ?? null,
        atualizadoPor: m?.atualizadoPor?.nome ?? null,
      };
    });
  }

  /** O modelo que está valendo para o formulário. */
  async modelo(tipo: string): Promise<string> {
    this.exigirTipo(tipo);
    const m = await this.prisma.mensagemConfirmacao.findUnique({ where: { tipo } });
    return m?.texto ?? MENSAGENS_PADRAO[tipo]!;
  }

  /** A mensagem pronta para mandar. */
  async montar(tipo: string, dados: DadosMensagem): Promise<string> {
    return montarMensagem(await this.modelo(tipo), dados);
  }

  /** Salvar o texto igual ao padrão é o mesmo que restaurar: não guarda cópia. */
  async salvar(tipo: string, texto: string, usuarioId: string): Promise<MensagemConfirmacaoResumo> {
    this.exigirTipo(tipo);
    if (texto === MENSAGENS_PADRAO[tipo]) return this.restaurar(tipo);
    await this.prisma.mensagemConfirmacao.upsert({
      where: { tipo },
      create: { tipo, texto, atualizadoPorId: usuarioId },
      update: { texto, atualizadoPorId: usuarioId },
    });
    this.logger.log(`Mensagem de confirmação ${tipo} alterada por ${usuarioId}.`);
    return this.resumo(tipo);
  }

  async restaurar(tipo: string): Promise<MensagemConfirmacaoResumo> {
    this.exigirTipo(tipo);
    await this.prisma.mensagemConfirmacao.deleteMany({ where: { tipo } });
    return this.resumo(tipo);
  }

  private async resumo(tipo: string): Promise<MensagemConfirmacaoResumo> {
    return (await this.listar()).find((m) => m.tipo === tipo)!;
  }

  private exigirTipo(tipo: string): void {
    if (!(tipo in FORMULARIOS)) throw new NotFoundException('Formulário desconhecido.');
  }
}
