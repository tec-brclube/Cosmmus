import type { Funcao } from '@cosmmus/shared';
import { useAuth } from '../auth/AuthContext';
import { Selo, cx } from './ui';

/** As funções para marcar (aprovar, convidar, mudar). Inativa só aparece se a pessoa já tem. */
export function EscolhaFuncoes({ funcoes, marcadas, aoMudar, jaTinha = [] }: { funcoes: Funcao[]; marcadas: string[]; aoMudar: (slugs: string[]) => void; jaTinha?: string[] }) {
  const { user } = useAuth();
  const visiveis = funcoes.filter((f) => f.ativo || jaTinha.includes(f.slug));
  return (
    <div className="grid gap-2">
      {visiveis.map((f) => {
        // Só um Administrador dá a função Administrador.
        const bloqueada = f.sistema && !user?.administrador && !jaTinha.includes(f.slug);
        const marcada = marcadas.includes(f.slug);
        return (
          <label
            key={f.slug}
            className={cx(
              'flex gap-3 items-start rounded-xl border px-3.5 py-3 cursor-pointer',
              marcada ? 'border-paper-accent bg-[#f7f0ff]' : 'border-paper-line hover:border-paper-accent/40',
              bloqueada && 'opacity-50 cursor-not-allowed',
            )}
          >
            <input
              type="checkbox"
              className="mt-0.5 w-4 h-4 accent-paper-accent"
              checked={marcada}
              disabled={bloqueada}
              onChange={(e) => aoMudar(e.target.checked ? [...marcadas, f.slug] : marcadas.filter((s) => s !== f.slug))}
            />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                {f.nome}
                {f.sistema && <Selo tom="roxo">Tem tudo</Selo>}
                {!f.ativo && <Selo>Inativa</Selo>}
              </span>
              {f.descricao && <span className="block text-xs text-paper-muted mt-0.5">{f.descricao}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}
