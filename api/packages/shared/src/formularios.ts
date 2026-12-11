import { z } from 'zod';
import { FORMULARIOS, formularioDoProtocolo, tipoDoProtocolo } from './confirmacao.ts';

/**
 * Os campos de resumo de cada formulário (pelo id da pergunta no site), para a
 * lista mostrar quem preencheu sem abrir a resposta. Mudou o id no site, muda
 * aqui.
 */
export const CAMPOS_RESUMO: Readonly<Record<string, { nome?: string; email?: string; telefone?: string; organizacao?: string }>> = {
  COSMMUS: { nome: '2.1', email: '2.4', telefone: '2.5', organizacao: '1.2' },
  DIAG: { nome: '1', email: 'C1', telefone: 'C2', organizacao: '2' },
  COOP: { nome: '1', email: '6', telefone: '5', organizacao: '2' },
};

/** As 5 primeiras colunas da planilha são de controle (`META_HEADERS` no site), não perguntas. */
export const COLUNAS_CONTROLE = ['Data/hora', 'Protocolo', 'Status', 'Última atualização', 'Etapa alcançada'] as const;

export type StatusRespostaFormulario = 'EM_PREENCHIMENTO' | 'CONCLUIDA';

export interface ParPerguntaResposta {
  pergunta: string;
  resposta: string;
}

/**
 * Converte a linha da planilha (cabeçalhos + valores) no que se guarda: as
 * perguntas, sem as colunas de controle, e o resumo. Serve ao site e à
 * importação da planilha — é a mesma linha.
 */
export function lerLinhaFormulario(tipo: string, cabecalhos: readonly string[], valores: readonly string[]) {
  const respostas: ParPerguntaResposta[] = [];
  for (let i = 0; i < cabecalhos.length; i++) {
    const pergunta = (cabecalhos[i] ?? '').trim();
    if (!pergunta || (COLUNAS_CONTROLE as readonly string[]).includes(pergunta)) continue;
    respostas.push({ pergunta, resposta: (valores[i] ?? '').trim() });
  }
  const campos = CAMPOS_RESUMO[tipo] ?? {};
  const valorDo = (id?: string) => {
    if (!id) return null;
    const achado = respostas.find((r) => r.pergunta.startsWith(`${id} `));
    return achado?.resposta ? achado.resposta.slice(0, 200) : null;
  };
  return {
    respostas,
    nome: valorDo(campos.nome),
    email: valorDo(campos.email),
    telefone: valorDo(campos.telefone),
    organizacao: valorDo(campos.organizacao),
  };
}

/** "Concluído" na planilha → CONCLUIDA; o resto ("Em preenchimento") → EM_PREENCHIMENTO. */
export function statusDaPlanilha(status: string): StatusRespostaFormulario {
  return status.trim().toLowerCase().startsWith('conclu') ? 'CONCLUIDA' : 'EM_PREENCHIMENTO';
}

const texto = (max: number) => z.string().max(max);

/**
 * O que o site manda a cada salvamento (`POST /formularios/respostas`): o mesmo
 * corpo que vai para a planilha, mais a `chave` que o navegador gerou para o
 * protocolo. O nome do formulário vem do prefixo do protocolo, não daqui.
 */
export const SalvarRespostaFormularioSchema = z
  .object({
    protocolo: z
      .string()
      .trim()
      .max(40)
      .refine((p) => formularioDoProtocolo(p) !== null, 'Protocolo de formulário desconhecido.'),
    /** Gerada no navegador no primeiro salvamento; só quem a tem atualiza a resposta. */
    chave: z.string().regex(/^[A-Za-z0-9_-]{22,128}$/, 'Chave inválida.'),
    status: z.enum(['Em preenchimento', 'Concluído']),
    dataHora: texto(40).optional().default(''),
    headers: z.array(texto(600)).max(400),
    row: z.array(texto(10_000)).max(400),
  })
  .refine((b) => b.headers.length === b.row.length, 'Cabeçalhos e respostas não batem.')
  .transform((b) => ({ ...b, tipo: tipoDoProtocolo(b.protocolo)!, formulario: formularioDoProtocolo(b.protocolo)! }));
export type SalvarRespostaFormulario = z.infer<typeof SalvarRespostaFormularioSchema>;

export const FiltroRespostasSchema = z.object({
  tipo: z.enum(Object.keys(FORMULARIOS) as [string, ...string[]]).optional(),
  status: z.enum(['EM_PREENCHIMENTO', 'CONCLUIDA']).optional(),
  busca: z.string().trim().max(100).optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type FiltroRespostas = z.infer<typeof FiltroRespostasSchema>;

export interface RespostaFormularioResumo {
  id: string;
  protocolo: string;
  tipo: string;
  formulario: string;
  status: StatusRespostaFormulario;
  etapa: string | null;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  organizacao: string | null;
  origem: 'SITE' | 'PLANILHA';
  iniciadoEm: string;
  atualizadoEm: string;
  concluidoEm: string | null;
}

export interface RespostaFormularioDetalhe extends RespostaFormularioResumo {
  dataHoraSite: string | null;
  respostas: ParPerguntaResposta[];
}

export interface ListaRespostas {
  itens: RespostaFormularioResumo[];
  total: number;
  pagina: number;
  porPagina: number;
}

/** Contagem por formulário, para os cartões do topo. */
export interface ResumoFormularios {
  formularios: { tipo: string; formulario: string; concluidas: number; emPreenchimento: number; ultimos7Dias: number }[];
}
