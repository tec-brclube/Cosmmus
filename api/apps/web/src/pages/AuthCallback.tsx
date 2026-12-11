import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { tokenStore } from '../auth/token-store';
import { useAuth } from '../auth/AuthContext';

/** Recebe os tokens no fragmento (#access=…&refresh=…), guarda e volta para onde a pessoa ia. */
export function AuthCallbackPage() {
  const nav = useNavigate();
  const { recarregar } = useAuth();

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const access = params.get('access');
    const refresh = params.get('refresh');
    if (!access || !refresh) {
      nav('/login?erro=O%20login%20n%C3%A3o%20foi%20conclu%C3%ADdo.', { replace: true });
      return;
    }
    tokenStore.set(access, refresh);
    // Tira os tokens da barra de endereço (o caminho já traz o /admin).
    window.history.replaceState(null, '', window.location.pathname);
    let destino = '/';
    try {
      const d = sessionStorage.getItem('cosmmus.destino');
      sessionStorage.removeItem('cosmmus.destino');
      // Só caminho interno (nunca "//outro-site").
      if (d && d.startsWith('/') && !d.startsWith('//') && !d.startsWith('/login') && !d.startsWith('/auth')) destino = d;
    } catch {
      // sem armazenamento: o início
    }
    void recarregar().then(() => nav(destino, { replace: true }));
  }, [nav, recarregar]);

  return <div className="min-h-screen grid place-items-center text-sm text-paper-muted">Finalizando login…</div>;
}
