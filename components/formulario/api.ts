/**
 * O serviço da pasta `api/`: guarda as respostas dos formulários (para a área
 * administrativa) e manda a confirmação por WhatsApp.
 *
 * Sem `VITE_API_URL`, nada acontece — os formulários gravam só na planilha,
 * como antes. Nada daqui atrapalha o envio: não é esperado, e a falha nunca
 * chega à pessoa (a planilha continua sendo o registro principal). O que não
 * chegar à API fica guardado e sai depois (`sendToApi`).
 */
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '');

// ── Envio com garantia ──────────────────────────────────────────────────────
//
// Se a API não responder (fora do ar, internet caiu), o envio não se perde:
// tenta de novo algumas vezes enquanto a página está aberta e, se ainda assim
// não der, fica guardado neste navegador (localStorage) e sai na próxima vez
// que a pessoa abrir o site — por até 24 horas. A API ignora o repetido (mesmo
// protocolo), então reenviar não duplica nada.

interface Pendente {
  /** Muda a cada envio novo da mesma chave: a tentativa antiga para sozinha. */
  id: string;
  path: string;
  body: unknown;
  criadoEm: number;
}

const CAIXA = 'cosmmus.api.pendentes';
const VALIDADE_MS = 24 * 60 * 60 * 1000;
/** Esperas entre as tentativas com a página aberta, depois da primeira. */
const ESPERAS_MS = [5_000, 15_000, 45_000];
/** O navegador só garante o `keepalive` (envio que sobrevive a sair da página) até 64 KB. */
const LIMITE_KEEPALIVE = 60_000;
const emAndamento = new Set<string>();

const lerCaixa = (): Record<string, Pendente> => {
  try {
    return JSON.parse(window.localStorage.getItem(CAIXA) || '{}') as Record<string, Pendente>;
  } catch {
    return {};
  }
};

const gravarCaixa = (caixa: Record<string, Pendente>): void => {
  try {
    if (Object.keys(caixa).length) window.localStorage.setItem(CAIXA, JSON.stringify(caixa));
    else window.localStorage.removeItem(CAIXA);
  } catch {
    // sem armazenamento: valem só as tentativas com a página aberta
  }
};

const guardar = (chave: string, item: Pendente): void => {
  const caixa = lerCaixa();
  caixa[chave] = item;
  gravarCaixa(caixa);
};

/** Tira da caixa — só se ainda for este envio (um mais novo da mesma chave fica). */
const retirar = (chave: string, id: string): void => {
  const caixa = lerCaixa();
  if (caixa[chave]?.id !== id) return;
  delete caixa[chave];
  gravarCaixa(caixa);
};

/**
 * Uma tentativa. `entregue`: a API aceitou (ou já tinha). `descartar`: a API
 * recusou de vez (dado inválido, chave errada) — repetir dá o mesmo. `repetir`:
 * sem resposta, limite momentâneo (429) ou erro do servidor (5xx).
 */
const tentar = async (path: string, body: unknown): Promise<'entregue' | 'descartar' | 'repetir'> => {
  const texto = JSON.stringify(body);
  try {
    const r = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      // text/plain evita a requisição prévia de CORS; a API lê o JSON do mesmo jeito.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: texto,
      keepalive: texto.length < LIMITE_KEEPALIVE,
    });
    if (r.ok) return 'entregue';
    if (r.status === 408 || r.status === 429 || r.status >= 500) return 'repetir';
    return 'descartar';
  } catch {
    return 'repetir';
  }
};

const insistir = async (chave: string, id: string, rodada: number): Promise<void> => {
  const item = lerCaixa()[chave];
  if (!item || item.id !== id || emAndamento.has(id)) return;
  emAndamento.add(id);
  let resultado: Awaited<ReturnType<typeof tentar>>;
  try {
    resultado = await tentar(item.path, item.body);
  } finally {
    emAndamento.delete(id);
  }
  if (resultado !== 'repetir') {
    retirar(chave, id);
    return;
  }
  // Não deu: tenta de novo daqui a pouco; esgotadas as esperas, fica para a próxima visita.
  if (rodada < ESPERAS_MS.length) {
    window.setTimeout(() => void insistir(chave, id, rodada + 1), ESPERAS_MS[rodada]);
  }
};

/**
 * Manda um JSON para a API **sem esperar** e sem nunca atrapalhar o formulário,
 * mas com garantia: o que não chegar fica guardado e sai depois. `chave`
 * identifica o envio (ex.: `confirmacoes:DIAG-…`): um novo com a mesma chave
 * substitui o anterior ainda não entregue.
 */
export const sendToApi = (path: string, body: unknown, chave: string): void => {
  if (!API_URL) return;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  guardar(chave, { id, path, body, criadoEm: Date.now() });
  void insistir(chave, id, 0);
};

/**
 * Para quando a aba está fechando: guarda o envio e dispara o `sendBeacon`, que
 * sobrevive à página mas não diz se chegou. Por isso fica guardado: na próxima
 * visita sai de novo (a API trata o repetido).
 */
export const beaconToApi = (path: string, body: unknown, chave: string): void => {
  if (!API_URL) return;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  guardar(chave, { id, path, body, criadoEm: Date.now() });
  if (typeof navigator.sendBeacon !== 'function') return;
  try {
    navigator.sendBeacon(`${API_URL}${path}`, new Blob([JSON.stringify(body)], { type: 'text/plain;charset=utf-8' }));
  } catch {
    // fica na caixa
  }
};

/**
 * Manda o que ficou guardado de visitas anteriores (e o que esperava a internet
 * voltar). Chamado ao abrir o site e quando o navegador volta a ficar online.
 * O que passou de 24 horas é descartado.
 */
export const flushApiOutbox = (): void => {
  if (!API_URL) return;
  const caixa = lerCaixa();
  const agora = Date.now();
  let mudou = false;
  for (const [chave, item] of Object.entries(caixa)) {
    if (!item || typeof item.criadoEm !== 'number' || agora - item.criadoEm > VALIDADE_MS) {
      delete caixa[chave];
      mudou = true;
    }
  }
  if (mudou) gravarCaixa(caixa);
  // Uma tentativa por item; se falhar, continua guardado para a próxima.
  for (const [chave, item] of Object.entries(caixa)) void insistir(chave, item.id, ESPERAS_MS.length);
};

if (typeof window !== 'undefined') window.addEventListener('online', flushApiOutbox);

const memoria = new Map<string, string>();

/**
 * A chave secreta deste navegador para um protocolo. A API guarda o resumo
 * dela no primeiro salvamento e só aceita atualizações de quem a tem: o
 * protocolo aparece na tela, a chave não. Fica no localStorage junto com o
 * rascunho, para quem voltar depois continuar atualizando a mesma resposta.
 */
export const keyForProtocol = (protocol: string): string => {
  const storageKey = `cosmmus.chave.${protocol}`;
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved) return saved;
  } catch {
    // sem armazenamento: vale a memória da página
  }
  let key = memoria.get(protocol);
  if (!key) {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    memoria.set(protocol, key);
  }
  try {
    window.localStorage.setItem(storageKey, key);
  } catch {
    // idem
  }
  return key;
};
