/**
 * Regras puras da fila de confirmações — sem banco, testáveis.
 *
 * 🚨 O endereço de confirmação é público (o site o chama do navegador de quem
 * preencheu). Sem freio, qualquer um poderia usá-lo para disparar mensagens
 * pelo número da Cosmmus — e envio em massa é o que leva o WhatsApp a banir um
 * número conectado por API não oficial. Os limites contam no banco, então
 * valem também depois de um reinício.
 */

export interface LimitesConfirmacao {
  porIpHora: number;
  porTelefoneDia: number;
  geralHora: number;
}

export const LIMITES_PADRAO: LimitesConfirmacao = { porIpHora: 5, porTelefoneDia: 3, geralHora: 60 };

/** Lê os limites do ambiente; valor ausente ou inválido usa o padrão. */
export function lerLimites(env: (nome: string) => string | undefined): LimitesConfirmacao {
  const n = (nome: string, padrao: number) => {
    const v = Number(env(nome));
    return Number.isInteger(v) && v > 0 ? v : padrao;
  };
  return {
    porIpHora: n('CONFIRMACAO_LIMITE_POR_IP_HORA', LIMITES_PADRAO.porIpHora),
    porTelefoneDia: n('CONFIRMACAO_LIMITE_POR_TELEFONE_DIA', LIMITES_PADRAO.porTelefoneDia),
    geralHora: n('CONFIRMACAO_LIMITE_GERAL_HORA', LIMITES_PADRAO.geralHora),
  };
}

export interface ContagemRecente {
  ipUltimaHora: number;
  telefoneUltimoDia: number;
  geralUltimaHora: number;
}

/** Qual limite estourou, com a mensagem da recusa. `null` = pode enfileirar. */
export function limiteEstourado(c: ContagemRecente, l: LimitesConfirmacao): string | null {
  if (c.ipUltimaHora >= l.porIpHora || c.geralUltimaHora >= l.geralHora) {
    return 'Muitas solicitações. Tente novamente mais tarde.';
  }
  if (c.telefoneUltimoDia >= l.porTelefoneDia) return 'Limite de mensagens para este número atingido hoje.';
  return null;
}

/**
 * Quanto tempo uma confirmação espera na fila desde que entrou nela. Cobre o
 * celular desconectado por algumas horas (sem bateria, sem internet, alguém
 * precisando ler o QR de novo). Depois disso ela é descartada: "recebemos seu
 * formulário" dois dias depois confunde mais do que ajuda.
 */
export const VALIDADE_PENDENTE_MS = 6 * 60 * 60_000;

/** Falhas técnicas seguidas até desistir. Recusa definitiva não tenta de novo. */
export const MAX_TENTATIVAS = 5;

/** Espera antes da próxima tentativa, depois da n-ésima falha técnica (1, 2, …): 30 s, 2 min, 10 min, 30 min. */
export function esperaNovaTentativaMs(falhas: number): number {
  const esperas = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];
  return esperas[Math.min(Math.max(falhas, 1), esperas.length) - 1]!;
}

/**
 * O que fazer quando o envio de uma confirmação falha:
 * - `definitiva`: o WhatsApp ou a trava recusaram (sem WhatsApp, telefone
 *   inválido, fora da lista de teste) — tentar de novo dá o mesmo resultado;
 * - `esperar`: o número caiu entre a fila olhar e mandar — volta à fila sem
 *   gastar tentativa, como quando está desconectado;
 * - `tentar-de-novo`: falha técnica (conexão caiu no meio, timeout, erro do
 *   WhatsApp) — tenta de novo mais tarde, até `MAX_TENTATIVAS`.
 */
export function classificarFalha(status: number | undefined): 'definitiva' | 'esperar' | 'tentar-de-novo' {
  if (status === 400) return 'definitiva';
  if (status === 409) return 'esperar';
  return 'tentar-de-novo';
}

/** A fila manda uma por vez, com este intervalo entre elas — várias de uma vez parecem robô. */
export const INTERVALO_FILA_MS = 3_000;

/** Entrega/leitura só avançam: ENVIADA → ENTREGUE → LIDA. FALHOU só vale se ainda não foi entregue. */
export function statusAvanca(atual: string, novo: 'ENTREGUE' | 'LIDA' | 'FALHOU'): boolean {
  const ordem: Record<string, number> = { PENDENTE: 0, ENVIADA: 1, ENTREGUE: 2, LIDA: 3, FALHOU: 99 };
  if (novo === 'FALHOU') return atual === 'ENVIADA';
  return (ordem[atual] ?? 99) < ordem[novo]!;
}
