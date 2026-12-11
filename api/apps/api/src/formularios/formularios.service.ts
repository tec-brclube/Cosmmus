import { ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { Prisma, type RespostaFormulario } from '@cosmmus/db';
import {
  FORMULARIOS,
  lerLinhaFormulario,
  type FiltroRespostas,
  type ListaRespostas,
  type ParPerguntaResposta,
  type RespostaFormularioDetalhe,
  type RespostaFormularioResumo,
  type ResumoFormularios,
  type SalvarRespostaFormulario,
} from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { colunasDasRespostas, escreverCsv, lerLimitesRespostas, POR_PAGINA, type LimitesRespostas } from './formularios.regras';

const HORA_MS = 60 * 60 * 1000;
const sha256 = (t: string) => createHash('sha256').update(t).digest('hex');

export function resumoResposta(r: RespostaFormulario): RespostaFormularioResumo {
  return {
    id: r.id,
    protocolo: r.protocolo,
    tipo: r.tipo,
    formulario: r.formulario,
    status: r.status,
    etapa: r.etapa,
    nome: r.nome,
    email: r.email,
    telefone: r.telefone,
    organizacao: r.organizacao,
    origem: r.origem,
    iniciadoEm: r.iniciadoEm.toISOString(),
    atualizadoEm: r.atualizadoEm.toISOString(),
    concluidoEm: r.concluidoEm?.toISOString() ?? null,
  };
}

/**
 * As respostas dos formulários do site, guardadas também aqui (a planilha do
 * Google continua recebendo tudo). O site salva a cada campo; o protocolo é a
 * chave, e cada salvamento atualiza a mesma linha — como na planilha.
 */
@Injectable()
export class FormulariosService {
  private readonly limites: LimitesRespostas;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    config: ConfigService,
  ) {
    this.limites = lerLimitesRespostas({ get: (k) => config.get<string>(k) });
  }

  /**
   * Grava o salvamento do site.
   *
   * 🔒 O protocolo aparece na tela de quem preencheu; sozinho, ele não basta
   * para mexer na resposta. O navegador gera uma `chave` no primeiro salvamento
   * e só quem a tem atualiza a linha depois.
   */
  async salvar(dto: SalvarRespostaFormulario, ip: string): Promise<{ ok: true }> {
    const linha = lerLinhaFormulario(dto.tipo, dto.headers, dto.row);
    const concluida = dto.status === 'Concluído';
    const chaveHash = sha256(dto.chave);
    const dados = {
      respostas: linha.respostas as unknown as Prisma.InputJsonValue,
      nome: linha.nome,
      email: linha.email,
      telefone: linha.telefone,
      organizacao: linha.organizacao,
      etapa: (dto.row[4] ?? '').slice(0, 40) || null,
    };

    const atual = await this.prisma.respostaFormulario.findUnique({ where: { protocolo: dto.protocolo } });
    if (atual) {
      if (atual.chaveHash !== chaveHash) throw new ForbiddenException('Este protocolo pertence a outro preenchimento.');
      await this.prisma.respostaFormulario.update({
        where: { id: atual.id },
        // Concluída não volta a "em preenchimento" (o salvamento de saída pode chegar depois do envio).
        data: concluida && atual.status !== 'CONCLUIDA' ? { ...dados, status: 'CONCLUIDA', concluidoEm: new Date() } : dados,
      });
      return { ok: true };
    }

    const ipHash = this.crypto.resumo(ip || 'sem-ip');
    const desde = new Date(Date.now() - HORA_MS);
    const [doIp, geral] = await Promise.all([
      this.prisma.respostaFormulario.count({ where: { ipHash, iniciadoEm: { gte: desde } } }),
      this.prisma.respostaFormulario.count({ where: { origem: 'SITE', iniciadoEm: { gte: desde } } }),
    ]);
    if (doIp >= this.limites.novasPorIpHora || geral >= this.limites.novasGeralHora) {
      throw new HttpException('Muitos formulários em pouco tempo. Tente mais tarde.', HttpStatus.TOO_MANY_REQUESTS);
    }
    try {
      await this.prisma.respostaFormulario.create({
        data: {
          ...dados,
          protocolo: dto.protocolo,
          tipo: dto.tipo,
          formulario: dto.formulario,
          status: concluida ? 'CONCLUIDA' : 'EM_PREENCHIMENTO',
          concluidoEm: concluida ? new Date() : null,
          dataHoraSite: dto.dataHora.slice(0, 40) || null,
          origem: 'SITE',
          chaveHash,
          ipHash,
        },
      });
    } catch (e) {
      // Dois salvamentos do mesmo protocolo ao mesmo tempo: o segundo vira atualização.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.salvar(dto, ip);
      throw e;
    }
    return { ok: true };
  }

  private filtro(f: Omit<FiltroRespostas, 'pagina'>): Prisma.RespostaFormularioWhereInput {
    const busca = f.busca?.trim();
    return {
      ...(f.tipo ? { tipo: f.tipo } : {}),
      ...(f.status ? { status: f.status } : {}),
      ...(busca
        ? {
            OR: (['protocolo', 'nome', 'email', 'telefone', 'organizacao'] as const).map((campo) => ({
              [campo]: { contains: busca, mode: 'insensitive' as const },
            })),
          }
        : {}),
    };
  }

  async listar(f: FiltroRespostas): Promise<ListaRespostas> {
    const where = this.filtro(f);
    const [total, linhas] = await Promise.all([
      this.prisma.respostaFormulario.count({ where }),
      this.prisma.respostaFormulario.findMany({
        where,
        orderBy: { iniciadoEm: 'desc' },
        skip: (f.pagina - 1) * POR_PAGINA,
        take: POR_PAGINA,
      }),
    ]);
    return { itens: linhas.map(resumoResposta), total, pagina: f.pagina, porPagina: POR_PAGINA };
  }

  async detalhe(id: string): Promise<RespostaFormularioDetalhe> {
    const r = await this.prisma.respostaFormulario.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Resposta não encontrada.');
    return { ...resumoResposta(r), dataHoraSite: r.dataHoraSite, respostas: r.respostas as unknown as ParPerguntaResposta[] };
  }

  async resumo(): Promise<ResumoFormularios> {
    const semana = new Date(Date.now() - 7 * 24 * HORA_MS);
    const [porStatus, recentes] = await Promise.all([
      this.prisma.respostaFormulario.groupBy({ by: ['tipo', 'status'], _count: { _all: true } }),
      this.prisma.respostaFormulario.groupBy({ by: ['tipo'], where: { iniciadoEm: { gte: semana } }, _count: { _all: true } }),
    ]);
    const conta = (tipo: string, status: string) => porStatus.find((p) => p.tipo === tipo && p.status === status)?._count._all ?? 0;
    return {
      formularios: Object.entries(FORMULARIOS).map(([tipo, formulario]) => ({
        tipo,
        formulario,
        concluidas: conta(tipo, 'CONCLUIDA'),
        emPreenchimento: conta(tipo, 'EM_PREENCHIMENTO'),
        ultimos7Dias: recentes.find((r) => r.tipo === tipo)?._count._all ?? 0,
      })),
    };
  }

  /** As respostas de um formulário em CSV, uma linha por resposta, como a planilha. */
  async exportarCsv(f: Omit<FiltroRespostas, 'pagina'>): Promise<{ nomeArquivo: string; csv: string }> {
    const linhas = await this.prisma.respostaFormulario.findMany({ where: this.filtro(f), orderBy: { iniciadoEm: 'desc' }, take: 20_000 });
    const respostas = linhas.map((r) => r.respostas as unknown as ParPerguntaResposta[]);
    const perguntas = colunasDasRespostas(respostas);
    const data = (d: Date | null) => (d ? d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');
    const cabecalho = ['Protocolo', 'Formulário', 'Status', 'Etapa alcançada', 'Iniciado em', 'Concluído em', 'Última atualização', 'Origem', ...perguntas];
    const corpo = linhas.map((r, i) => {
      const porPergunta = new Map(respostas[i]!.map((x) => [x.pergunta, x.resposta]));
      return [
        r.protocolo,
        r.formulario,
        r.status === 'CONCLUIDA' ? 'Concluído' : 'Em preenchimento',
        r.etapa ?? '',
        data(r.iniciadoEm),
        data(r.concluidoEm),
        data(r.atualizadoEm),
        r.origem === 'PLANILHA' ? 'Planilha' : 'Site',
        ...perguntas.map((p) => porPergunta.get(p) ?? ''),
      ];
    });
    const hoje = new Date().toISOString().slice(0, 10);
    return { nomeArquivo: `formularios-${(f.tipo ?? 'todos').toLowerCase()}-${hoje}.csv`, csv: escreverCsv([cabecalho, ...corpo]) };
  }
}
