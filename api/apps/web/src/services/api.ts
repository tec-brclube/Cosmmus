import type { Me, TokenPair } from '@cosmmus/shared';
import { tokenStore } from '../auth/token-store';

// Padrão: /api, no mesmo endereço (cosmmus.com/api; o Nginx, ou o Vite no dev, repassa
// para a API sem o prefixo).
export const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

/** Para onde o botão "Entrar com o Google" leva: a API redireciona para o Google. */
export const URL_LOGIN_GOOGLE = `${API_BASE}/auth/google`;

interface FetchOptions extends RequestInit {
  /** Não tenta renovar o token no 401 (evita laço no próprio /auth/refresh). */
  skipAuthRetry?: boolean;
}

async function rawFetch(path: string, opts: FetchOptions = {}): Promise<Response> {
  const headers = new Headers(opts.headers);
  if (!headers.has('Content-Type') && typeof opts.body === 'string') headers.set('Content-Type', 'application/json');
  const access = tokenStore.access;
  if (access && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${access}`);
  return fetch(`${API_BASE}${path}`, { ...opts, headers });
}

export async function apiFetch(path: string, opts: FetchOptions = {}): Promise<Response> {
  let res = await rawFetch(path, opts);
  if (res.status === 401 && !opts.skipAuthRetry && tokenStore.refresh) {
    if (await tryRefresh()) res = await rawFetch(path, opts);
  }
  return res;
}

let refreshing: Promise<boolean> | null = null;

/**
 * Renova o token. ⚠️ **Uma aba por vez** (trava `cosmmus-refresh`): o refresh
 * gira a cada uso, e duas abas renovando juntas fariam a perdedora apagar a
 * sessão que a vencedora acabou de gravar. Igual ao ERP.
 */
async function tryRefresh(): Promise<boolean> {
  if (refreshing) return refreshing;
  const usado = tokenStore.refresh;
  if (!usado) return false;
  const renovar = async (): Promise<boolean> => {
    if (tokenStore.refresh !== usado) return !!tokenStore.refresh;
    const res = await rawFetch('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: usado }), skipAuthRetry: true });
    if (!res.ok) {
      if (tokenStore.refresh === usado) tokenStore.clear();
      return !!tokenStore.refresh;
    }
    const data = (await res.json()) as TokenPair;
    tokenStore.set(data.accessToken, data.refreshToken);
    return true;
  };
  const vez: Promise<boolean> =
    typeof navigator !== 'undefined' && navigator.locks
      ? (navigator.locks.request('cosmmus-refresh', renovar) as unknown as Promise<boolean>)
      : renovar();
  refreshing = vez.finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export const MSG_ERRO_SERVIDOR = 'Não foi possível concluir a operação. Tente novamente.';

/** A frase que a API escreveu (`message`, ou o motivo da validação), sem o código HTTP. */
export function mensagemDeErro(status: number, corpo: string): string {
  try {
    const j = JSON.parse(corpo) as { message?: string | string[]; issues?: { message: string }[] };
    if (j.issues?.length) return j.issues.map((i) => i.message).join(' ');
    const m = Array.isArray(j.message) ? j.message.join(' ') : j.message;
    if (m && !/^(internal server error|bad gateway|service unavailable)$/i.test(m)) return m;
  } catch {
    // corpo não é JSON
  }
  if (status === 401) return 'Sua sessão expirou. Entre de novo.';
  if (status === 403) return 'Você não tem permissão para isto.';
  return MSG_ERRO_SERVIDOR;
}

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

async function json<T>(res: Response): Promise<T> {
  const corpo = await res.text();
  if (!res.ok) throw new ErroApi(res.status, mensagemDeErro(res.status, corpo));
  return (corpo ? JSON.parse(corpo) : null) as T;
}

export const api = {
  get: <T>(path: string) => apiFetch(path).then((r) => json<T>(r)),
  post: <T>(path: string, body?: unknown) => apiFetch(path, { method: 'POST', body: JSON.stringify(body ?? {}) }).then((r) => json<T>(r)),
  put: <T>(path: string, body: unknown) => apiFetch(path, { method: 'PUT', body: JSON.stringify(body) }).then((r) => json<T>(r)),
  patch: <T>(path: string, body: unknown) => apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) }).then((r) => json<T>(r)),
  delete: <T>(path: string) => apiFetch(path, { method: 'DELETE' }).then((r) => json<T>(r)),
};

/** Baixa um arquivo de uma rota com login (o `<a href>` não manda o token). */
export async function baixar(path: string, nomePadrao: string): Promise<void> {
  const res = await apiFetch(path);
  if (!res.ok) throw new ErroApi(res.status, mensagemDeErro(res.status, await res.text()));
  const nome = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? nomePadrao;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const authApi = {
  me: () => api.get<Me>('/auth/me'),
  async logout(): Promise<void> {
    const refresh = tokenStore.refresh;
    if (refresh) await rawFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: refresh }), skipAuthRetry: true }).catch(() => undefined);
    tokenStore.clear();
  },
};
