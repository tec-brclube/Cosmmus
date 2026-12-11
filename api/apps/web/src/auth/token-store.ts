const ACCESS_KEY = 'cosmmus.access';
const REFRESH_KEY = 'cosmmus.refresh';

type Listener = () => void;
const listeners = new Set<Listener>();

/** Os tokens no localStorage, com aviso a quem escuta (a mesma peça do ERP). */
export const tokenStore = {
  get access(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh: string): void {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
    listeners.forEach((fn) => fn());
  },
  clear(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    listeners.forEach((fn) => fn());
  },
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
