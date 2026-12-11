import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'carregando') {
    return <div className="min-h-screen grid place-items-center text-sm font-medium text-paper-muted">Carregando…</div>;
  }
  if (status === 'anonimo') {
    // O destino volta depois do login com o Google.
    try {
      sessionStorage.setItem('cosmmus.destino', location.pathname + location.search);
    } catch {
      // sem armazenamento, volta ao início
    }
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}
