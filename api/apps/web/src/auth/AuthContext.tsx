import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Me, Permissao } from '@cosmmus/shared';
import { authApi } from '../services/api';
import { tokenStore } from './token-store';

interface AuthState {
  status: 'carregando' | 'autenticado' | 'anonimo';
  user: Me | null;
}

interface AuthValue extends AuthState {
  recarregar: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: tokenStore.access ? 'carregando' : 'anonimo', user: null });

  const recarregar = useCallback(async () => {
    if (!tokenStore.access) {
      setState({ status: 'anonimo', user: null });
      return;
    }
    try {
      setState({ status: 'autenticado', user: await authApi.me() });
    } catch {
      tokenStore.clear();
      setState({ status: 'anonimo', user: null });
    }
  }, []);

  useEffect(() => {
    void recarregar();
    return tokenStore.subscribe(() => {
      if (!tokenStore.access) setState({ status: 'anonimo', user: null });
    });
  }, [recarregar]);

  const logout = useCallback(async () => {
    await authApi.logout();
    setState({ status: 'anonimo', user: null });
  }, []);

  return <AuthContext.Provider value={{ ...state, recarregar, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth usado fora de <AuthProvider>');
  return ctx;
}

/** A pessoa pode? Com várias chaves, basta uma. Só para esconder — quem barra é a API. */
export function usePode(...chaves: Permissao[]): boolean {
  const { user } = useAuth();
  return podeNa(user, ...chaves);
}

export function podeNa(user: Me | null | undefined, ...chaves: Permissao[]): boolean {
  return !!user && chaves.some((c) => user.permissoes.includes(c));
}
