/**
 * Regras puras do canal WhatsApp Web — o que fazer quando a conexão cai,
 * quanto esperar para tentar de novo, para quem pode mandar. Sem Baileys e sem
 * banco: é o que dá para testar sem um celular conectado.
 *
 * Copiadas de `apps/api/src/whatsapp-web/whatsapp-web.regras.ts` do ERP do
 * BR Clube. O telefone (que lá vem do `whatsapp-cloud.adapter` e do
 * `@br-clube-erp/shared`) foi trazido para cá, só Brasil.
 */

/** Os códigos que o Baileys devolve ao fechar a conexão (`DisconnectReason`). */
export const CODIGO = {
  deslogado: 401,
  proibido: 403,
  perdida: 408,
  fechada: 428,
  substituida: 440,
  sessaoRuim: 500,
  reiniciar: 515,
  /** "Connection Failure": o WhatsApp recusou a versão do WhatsApp Web informada. */
  versaoRecusada: 405,
} as const;

export type DecisaoQueda =
  /** Logo depois de ler o QR o WhatsApp pede para reabrir — não é queda. */
  | { acao: 'reabrir-ja' }
  /** Queda de rede/servidor: as chaves continuam valendo, tenta de novo. */
  | { acao: 'reconectar'; motivo: string }
  /** A sessão acabou: só volta com QR novo. As chaves são apagadas. */
  | { acao: 'encerrar-sessao'; motivo: string }
  /** Não adianta insistir sozinho — alguém precisa olhar. As chaves ficam. */
  | { acao: 'parar'; motivo: string };

const MOTIVO_VERSAO_RECUSADA =
  'O WhatsApp recusou a conexão (405): a versão do WhatsApp Web informada não é mais aceita.';

/** O que `fetchLatestWaWebVersion` e `fetchLatestBaileysVersion` devolvem. */
export interface VersaoConsultada {
  version: [number, number, number];
  isLatest: boolean;
}

/**
 * Qual versão do WhatsApp Web informar ao conectar. A do próprio
 * web.whatsapp.com vem primeiro: a lista do GitHub do Baileys parou de ser
 * atualizada e o WhatsApp passou a recusá-la com 405 (ERP, 30/11/2026).
 */
export function escolherVersaoWhatsappWeb(
  doWhatsappWeb: VersaoConsultada,
  doBaileys: VersaoConsultada | null,
): [number, number, number] | undefined {
  if (doWhatsappWeb.isLatest) return doWhatsappWeb.version;
  if (doBaileys?.isLatest) return doBaileys.version;
  return undefined;
}

/**
 * O que fazer quando a conexão fecha.
 *
 * `aguardandoQr`: a conexão nunca abriu nesta tentativa — ninguém leu o QR.
 * Nesse caso qualquer fechamento (menos o 515 do pareamento) encerra: gerar QR
 * novo para sempre, sem ninguém olhando o painel, é o servidor falando sozinho
 * com o WhatsApp.
 */
export function decidirAposQueda(
  codigo: number | undefined,
  aguardandoQr: boolean,
  /** O WhatsApp chegou a mandar algum QR nesta tentativa. */
  qrExibido = true,
  /** A mensagem do erro do Baileys, ex.: `Stream Errored (ack)`. */
  detalhe = '',
): DecisaoQueda {
  if (codigo === CODIGO.reiniciar) return { acao: 'reabrir-ja' };
  if (aguardandoQr) {
    if (codigo === CODIGO.versaoRecusada) return { acao: 'encerrar-sessao', motivo: MOTIVO_VERSAO_RECUSADA };
    if (!qrExibido) {
      return {
        acao: 'encerrar-sessao',
        motivo: `O WhatsApp encerrou a conexão antes de gerar o QR code${codigo ? ` (código ${codigo})` : ''}.`,
      };
    }
    return { acao: 'encerrar-sessao', motivo: 'O QR code não foi lido a tempo.' };
  }
  // 🚨 O Baileys devolve 500 para todo erro de fluxo que não conhece — e isso apagou
  // a sessão de um número que estava bom no ERP (01/12/2026). Erro de fluxo é queda.
  if (codigo === CODIGO.sessaoRuim && detalhe.startsWith('Stream Errored')) {
    return { acao: 'reconectar', motivo: 'A conexão caiu (500). Tentando voltar sozinha.' };
  }
  switch (codigo) {
    case CODIGO.versaoRecusada:
      return { acao: 'reconectar', motivo: `${MOTIVO_VERSAO_RECUSADA} Nova tentativa automática.` };
    case CODIGO.deslogado:
      return { acao: 'encerrar-sessao', motivo: 'O aparelho foi desconectado pelo celular. Conecte de novo lendo o QR.' };
    case CODIGO.sessaoRuim:
      return { acao: 'encerrar-sessao', motivo: 'A sessão salva ficou inválida. Conecte de novo lendo o QR.' };
    case CODIGO.proibido:
      // 403 é o WhatsApp recusando a conta — pode ser bloqueio. Insistir piora.
      return {
        acao: 'parar',
        motivo: 'O WhatsApp recusou a conexão (403). Confira o número no celular antes de reconectar.',
      };
    case CODIGO.substituida:
      // Outra conexão com as mesmas chaves abriu — quase sempre um segundo processo.
      // Reconectar faria os dois se derrubarem em loop.
      return {
        acao: 'parar',
        motivo:
          'Outra conexão com esta mesma sessão foi aberta (440). Só um servidor pode segurar o número — confira WHATSAPP_WEB_ATIVO.',
      };
    default:
      return { acao: 'reconectar', motivo: `A conexão caiu${codigo ? ` (${codigo})` : ''}. Tentando voltar sozinha.` };
  }
}

/**
 * Espera antes da tentativa `n` (1, 2, 3...): 5 s, 10 s, 20 s, 40 s... até 5
 * minutos. Crescente porque, se o WhatsApp está recusando, bater na porta a cada
 * segundo é o jeito mais rápido de parecer um robô.
 */
export function esperaReconexaoMs(tentativa: number): number {
  const base = 5_000 * 2 ** Math.max(0, tentativa - 1);
  return Math.min(base, 5 * 60_000);
}

/** `55629...:12@s.whatsapp.net` → `55629...` (o número do aparelho conectado). */
export function telefoneDoJid(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const numero = jid.split('@')[0]?.split(':')[0] ?? '';
  return /^\d{8,15}$/.test(numero) ? numero : null;
}

// ── Telefone ────────────────────────────────────────────────────────────────

/**
 * Telefone brasileiro como o WhatsApp entende: `55` + DDD + número, só dígitos.
 * Aceita o que as pessoas digitam no site: "(62) 99999-0000", "+55 62 9999 0000",
 * "062 99999 0000". `null` quando não dá para ter certeza do número.
 */
export function normalizarTelefoneBR(bruto: string): string | null {
  let d = bruto.replace(/\D/g, '');
  if (d.startsWith('0')) d = d.replace(/^0+/, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99) return null;
  // Celular com 11 dígitos sempre começa com 9 depois do DDD.
  if (d.length === 11 && d[2] !== '9') return null;
  return `55${d}`;
}

/**
 * O mesmo celular com e sem o nono dígito. Número antigo pode estar
 * registrado no WhatsApp sem ele. Fixo (começa com 2–5) não tem variante.
 */
export function variantesTelefoneBR(e164: string): string[] {
  const ddd = e164.slice(2, 4);
  const numero = e164.slice(4);
  if (numero.length === 9 && numero.startsWith('9')) return [e164, `55${ddd}${numero.slice(1)}`];
  if (numero.length === 8 && /^[6-9]/.test(numero)) return [e164, `55${ddd}9${numero}`];
  return [e164];
}

/**
 * Os JIDs a perguntar ao WhatsApp para um telefone: com e sem o nono dígito.
 * Mandar para o JID errado não dá erro — só não chega.
 */
export function jidsCandidatos(e164: string): string[] {
  return variantesTelefoneBR(e164).map((t) => `${t}@s.whatsapp.net`);
}

/** Telefone para log e painel sem expor o número inteiro: `5562*****0000`. */
export function mascararTelefone(e164: string): string {
  if (e164.length <= 8) return e164;
  return `${e164.slice(0, 4)}${'*'.repeat(e164.length - 8)}${e164.slice(-4)}`;
}

// ── Trava de destinos ───────────────────────────────────────────────────────

/** A trava de destinos (`WHATSAPP_WEB_SOMENTE_PARA`), lida do ambiente. `null` = sem trava. */
export function lerSomentePara(raw: string | undefined): string[] | null {
  if (!raw?.trim()) return null;
  return raw
    .split(',')
    .map((t) => normalizarTelefoneBR(t.trim()))
    .filter((t): t is string => Boolean(t));
}

export type ChecagemDestino = { ok: true } | { ok: false; motivo: string };

/**
 * Pode mandar para este número?
 *
 * 🔒 **Fora de produção a trava é obrigatória**, como no ERP: sem lista, nada
 * sai. Um teste local não pode chegar a quem preencheu o formulário de verdade.
 * Falhar fechado é o ponto. A comparação tolera o nono dígito.
 */
export function checarDestino(e164: string, somentePara: string[] | null, producao: boolean): ChecagemDestino {
  if (!somentePara) {
    return producao
      ? { ok: true }
      : {
          ok: false,
          motivo: 'Fora de produção o WhatsApp Web só manda para os números de WHATSAPP_WEB_SOMENTE_PARA, e a lista está vazia.',
        };
  }
  const alvo = new Set(variantesTelefoneBR(e164));
  const permitido = somentePara.some((p) => variantesTelefoneBR(p).some((v) => alvo.has(v)));
  return permitido
    ? { ok: true }
    : { ok: false, motivo: `${mascararTelefone(e164)} não está em WHATSAPP_WEB_SOMENTE_PARA — envio bloqueado.` };
}

/**
 * O status de entrega do Baileys (`proto.WebMessageInfo.Status`) no vocabulário
 * da trilha. `null` = não muda nada (pendente, ou já sabíamos).
 */
export function statusEnvioDoBaileys(status: number | null | undefined): 'ENTREGUE' | 'LIDA' | 'FALHOU' | null {
  switch (status) {
    case 0:
      return 'FALHOU';
    case 3:
      return 'ENTREGUE';
    case 4:
    case 5:
      return 'LIDA';
    default:
      return null;
  }
}
