import { z } from 'zod';
import { FORMULARIOS } from './confirmacao.ts';

/**
 * **As mensagens de confirmação**: uma por formulário, editáveis no painel
 * (WhatsApp › Mensagens). O texto padrão vive aqui; o que alguém editar fica no
 * banco (`MensagemConfirmacao`) e vale no lugar dele. "Restaurar padrão" apaga
 * a versão editada.
 *
 * A montagem (`montarMensagem`) é a mesma na API, que manda, e no painel, que
 * mostra a prévia — o que se vê é o que sai.
 */

/** As variáveis que o texto aceita, entre chaves. Qualquer outra `{...}` é recusada ao salvar. */
export const VARIAVEIS_MENSAGEM = [
  { chave: 'nome', descricao: 'Primeiro nome de quem preencheu. Sem nome, some junto com a vírgula antes dele.' },
  { chave: 'protocolo', descricao: 'O protocolo mostrado na tela do site. Ex.: DIAG-20261211-A1B2.' },
  { chave: 'formulario', descricao: 'O nome do formulário. Ex.: Diagnóstico Cosmmus.' },
] as const;
export type VariavelMensagem = (typeof VARIAVEIS_MENSAGEM)[number]['chave'];

/**
 * 🧪 Os textos padrão ainda começam pela marca de teste: enquanto o envio de
 * confirmações estiver em teste, quem recebe precisa saber. Para tirar, basta
 * apagar a primeira linha no painel.
 */
const MARCA_TESTE = '🧪 *MENSAGEM DE TESTE*\n\n';

export const MENSAGENS_PADRAO: Readonly<Record<string, string>> = {
  COSMMUS:
    MARCA_TESTE +
    'Olá, {nome}! Aqui é a *Cosmmus Business*.\n\n' +
    'Recebemos o formulário de *{formulario}* da sua organização.\n' +
    'Protocolo: *{protocolo}*\n\n' +
    'Nossa equipe vai analisar as informações e entrar em contato para os próximos passos da avaliação de riscos psicossociais.',
  DIAG:
    MARCA_TESTE +
    'Olá, {nome}! Aqui é a *Cosmmus Business*.\n\n' +
    'Recebemos o seu *{formulario}*.\n' +
    'Protocolo: *{protocolo}*\n\n' +
    'Vamos analisar as respostas e retornar com uma leitura do momento do seu negócio e os caminhos possíveis.',
  COOP:
    MARCA_TESTE +
    'Olá, {nome}! Aqui é a *Cosmmus Coop*.\n\n' +
    'Recebemos a sua mensagem.\n' +
    'Protocolo: *{protocolo}*\n\n' +
    'Vamos entender o momento da cooperativa e responder com uma proposta de primeiro passo.',
};

/**
 * "maria DA silva" → "Maria".
 *
 * Só letras (com acento), hífen e apóstrofo, até 30 caracteres: o nome vem do
 * formulário público e não pode virar um jeito de pôr link ou texto qualquer
 * na mensagem. O que não parece nome é descartado e a saudação fica sem nome.
 */
export function primeiroNome(nome: string | undefined): string {
  const primeiro = (nome ?? '').trim().split(/\s+/)[0] ?? '';
  if (!/^[\p{L}][\p{L}'’-]{0,29}$/u.test(primeiro)) return '';
  return primeiro.charAt(0).toLocaleUpperCase('pt-BR') + primeiro.slice(1).toLocaleLowerCase('pt-BR');
}

/** O WhatsApp interpreta `*`, `_`, `~` e crase como formatação. */
export function semFormatacao(texto: string): string {
  return texto.replace(/[*_~`]/g, '').trim();
}

export interface DadosMensagem {
  /** Nome do formulário (`formularioDoProtocolo`). */
  formulario: string;
  protocolo: string;
  /** Nome de quem preencheu, como veio. Pode faltar. */
  nome?: string;
}

/**
 * Preenche o modelo. O nome passa por `primeiroNome`; sem nome, `{nome}` sai
 * junto com o que o separa ("Olá, {nome}!" → "Olá!").
 */
export function montarMensagem(modelo: string, dados: DadosMensagem): string {
  const nome = primeiroNome(semFormatacao(dados.nome ?? ''));
  let texto = modelo;
  if (!nome) {
    texto = texto
      .replace(/(,\s*|[ \t]+)\{nome\}/g, '')
      .replace(/\{nome\}[,;:]?[ \t]*/g, '');
  }
  return texto
    .replace(/\{nome\}/g, nome)
    .replace(/\{protocolo\}/g, semFormatacao(dados.protocolo))
    .replace(/\{formulario\}/g, semFormatacao(dados.formulario))
    .trim();
}

/** As `{...}` do texto que não são variáveis conhecidas — provavelmente erro de digitação. */
export function variaveisDesconhecidas(texto: string): string[] {
  const conhecidas = new Set<string>(VARIAVEIS_MENSAGEM.map((v) => v.chave));
  const achadas = [...texto.matchAll(/\{([^{}\n]{0,40})\}/g)].map((m) => m[1]!);
  return [...new Set(achadas.filter((v) => !conhecidas.has(v)))];
}

/** O tamanho máximo do texto — confirmação longa demais ninguém lê. */
export const MAX_MENSAGEM = 1500;

export const SalvarMensagemSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(10, 'Escreva a mensagem (pelo menos 10 caracteres).')
    .max(MAX_MENSAGEM, `A mensagem passa de ${MAX_MENSAGEM} caracteres.`)
    .superRefine((t, ctx) => {
      const erradas = variaveisDesconhecidas(t);
      if (erradas.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Variável desconhecida: ${erradas.map((v) => `{${v}}`).join(', ')}. Use ${VARIAVEIS_MENSAGEM.map((v) => `{${v.chave}}`).join(', ')}.`,
        });
      }
    }),
});
export type SalvarMensagem = z.infer<typeof SalvarMensagemSchema>;

/** Os tipos de formulário (o prefixo do protocolo). */
export const TIPOS_FORMULARIO = Object.keys(FORMULARIOS) as [string, ...string[]];

/** Uma mensagem no painel. */
export interface MensagemConfirmacaoResumo {
  tipo: string;
  formulario: string;
  /** O texto que está valendo (o editado, ou o padrão). */
  texto: string;
  padrao: string;
  /** Alguém editou: `texto` é diferente do padrão. */
  personalizada: boolean;
  atualizadoEm: string | null;
  atualizadoPor: string | null;
}
