import { Navigate } from 'react-router-dom';
import { Hourglass } from 'lucide-react';
import { useAuth, podeNa } from '../auth/AuthContext';
import { MENU } from '../components/Casca';
import { Cartao } from '../components/ui';

/** O início é a primeira tela que a pessoa pode ver. Sem nenhuma, explica o que fazer. */
export function InicioPage() {
  const { user } = useAuth();
  const primeira = MENU.find((i) => podeNa(user, ...i.permissao));
  if (primeira) return <Navigate to={primeira.para} replace />;
  return (
    <Cartao className="max-w-md mx-auto mt-16 px-8 py-10 text-center grid justify-items-center gap-3">
      <span className="w-12 h-12 rounded-full bg-paper-bg text-paper-muted grid place-items-center">
        <Hourglass size={22} aria-hidden="true" />
      </span>
      <h1 className="text-xl font-extrabold">Você ainda não tem permissões</h1>
      <p className="text-sm text-paper-soft">Seu acesso está ativo, mas nenhuma das suas funções libera uma tela. Peça a um administrador.</p>
    </Cartao>
  );
}
