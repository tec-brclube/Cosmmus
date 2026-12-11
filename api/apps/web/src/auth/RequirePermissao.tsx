import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { CATALOGO_PERMISSOES, type Permissao } from '@cosmmus/shared';
import { useAuth, podeNa } from './AuthContext';
import { Cartao } from '../components/ui';

const ROTULO = new Map<string, string>(CATALOGO_PERMISSOES.map((p) => [p.chave, p.rotulo]));

/** Esconde a tela de quem não tem nenhuma das permissões. Quem barra de verdade é a API. */
export function RequirePermissao({ permissao, children }: { permissao: Permissao[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (podeNa(user, ...permissao)) return <>{children}</>;
  return (
    <Cartao className="max-w-md mx-auto mt-16 px-8 py-10 text-center grid justify-items-center gap-3">
      <span className="w-12 h-12 rounded-full bg-paper-bg text-paper-muted grid place-items-center">
        <Lock size={22} aria-hidden="true" />
      </span>
      <h1 className="text-xl font-extrabold">Acesso restrito</h1>
      <p className="text-sm text-paper-soft">
        Esta tela pede a permissão <strong className="text-paper-ink">{permissao.map((p) => ROTULO.get(p) ?? p).join(' ou ')}</strong>.
        Peça a um administrador.
      </p>
    </Cartao>
  );
}
