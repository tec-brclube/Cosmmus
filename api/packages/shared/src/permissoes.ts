import { z } from 'zod';

/**
 * **Catálogo de permissões** da área administrativa — o mesmo modelo do ERP
 * (docs/PERMISSOES.md lá): cada permissão é uma chave `área.coisa.ação`, e o
 * administrador não cria permissão, só combina as do catálogo em funções.
 *
 * Uma permissão só existe se o código a checa (`@Permite` na API). Permissão
 * nova entra desmarcada em todas as funções.
 */
export const CATALOGO_PERMISSOES = [
  {
    chave: 'formularios.ver',
    area: 'Formulários',
    rotulo: 'Ver formulários',
    descricao: 'Lista e respostas completas dos formulários do site, com os dados de contato de quem preencheu.',
  },
  {
    chave: 'formularios.exportar',
    area: 'Formulários',
    rotulo: 'Exportar formulários',
    descricao: 'Baixar as respostas de um formulário em planilha (CSV).',
  },
  {
    chave: 'config.whatsapp',
    area: 'Configurações',
    rotulo: 'WhatsApp de confirmações',
    descricao: 'Conectar e desconectar o celular que envia as confirmações, mandar mensagem de teste e ver os envios.',
  },
  {
    chave: 'config.mensagens',
    area: 'Configurações',
    rotulo: 'Editar mensagens de confirmação',
    descricao: 'Mudar o texto que cada formulário manda pelo WhatsApp a quem o conclui, e restaurar o padrão.',
  },
  {
    chave: 'config.usuarios.gerir',
    area: 'Configurações',
    rotulo: 'Gerir usuários',
    descricao: 'Aprovar, convidar, desativar e reativar pessoas; dar funções e ajustes de permissão.',
  },
  {
    chave: 'config.funcoes.gerir',
    area: 'Configurações',
    rotulo: 'Gerir funções',
    descricao: 'Criar e editar funções e as permissões de cada uma.',
  },
] as const;

export type Permissao = (typeof CATALOGO_PERMISSOES)[number]['chave'];
export const PERMISSOES: readonly Permissao[] = CATALOGO_PERMISSOES.map((p) => p.chave);

export function ehPermissao(chave: string): chave is Permissao {
  return (PERMISSOES as readonly string[]).includes(chave);
}

/** Funções de sistema: têm todas as permissões e não se editam. */
export const FUNCOES_COM_TUDO = ['administrador'] as const;

export function ehFuncaoComTudo(slug: string): boolean {
  return (FUNCOES_COM_TUDO as readonly string[]).includes(slug);
}

const PermissaoSchema = z.string().refine(ehPermissao, 'Permissão desconhecida.') as unknown as z.ZodType<Permissao>;

export const FuncaoSchema = z.object({
  nome: z.string().trim().min(2, 'Dê um nome à função.').max(60),
  descricao: z.string().trim().max(200).optional().default(''),
  permissoes: z.array(PermissaoSchema).max(PERMISSOES.length).default([]),
});
export type FuncaoValidada = z.infer<typeof FuncaoSchema>;

export const AtualizarFuncaoSchema = z.object({
  nome: z.string().trim().min(2, 'Dê um nome à função.').max(60).optional(),
  descricao: z.string().trim().max(200).optional(),
  permissoes: z.array(PermissaoSchema).max(PERMISSOES.length).optional(),
  ativo: z.boolean().optional(),
});
export type AtualizarFuncaoValidada = z.infer<typeof AtualizarFuncaoSchema>;

export type TipoAjustePermissao = 'CONCEDIDA' | 'RETIRADA';

export const AjustesPermissaoSchema = z.object({
  ajustes: z
    .array(z.object({ permissao: PermissaoSchema, tipo: z.enum(['CONCEDIDA', 'RETIRADA']) }))
    .max(PERMISSOES.length)
    .refine((a) => new Set(a.map((x) => x.permissao)).size === a.length, 'Cada permissão aparece uma vez só.'),
});
export type AjustesPermissao = z.infer<typeof AjustesPermissaoSchema>;

export interface Funcao {
  id: string;
  slug: string;
  nome: string;
  descricao: string | null;
  ativo: boolean;
  /** Administrador: tem tudo e não se edita. */
  sistema: boolean;
  permissoes: Permissao[];
  /** Pessoas ativas com a função. */
  pessoas: number;
}

/** O que uma pessoa pode, e de onde vem cada permissão (Usuários › pessoa). */
export interface PermissoesDoUsuario {
  tudo: boolean;
  funcoes: { slug: string; nome: string; ativo: boolean }[];
  ajustes: { permissao: Permissao; tipo: TipoAjustePermissao }[];
  efetivas: { permissao: Permissao; pode: boolean; dasFuncoes: string[] }[];
  /** Falso para a própria pessoa e para quem tem tudo. */
  podeAjustar: boolean;
}
