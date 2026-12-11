import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, LoaderCircle, X } from 'lucide-react';

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function Cartao({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('bg-paper-card border border-paper-line rounded-2xl', className)}>{children}</section>;
}

type Variante = 'primaria' | 'secundaria' | 'perigo' | 'discreta';

const VARIANTES: Record<Variante, string> = {
  primaria: 'bg-paper-accent text-white hover:bg-[#6500bb] disabled:bg-paper-accent/50',
  secundaria: 'bg-white text-paper-ink border border-paper-line hover:border-paper-accent hover:text-paper-accent disabled:opacity-50',
  perigo: 'bg-white text-paper-danger border border-paper-danger/30 hover:bg-paper-danger hover:text-white disabled:opacity-50',
  discreta: 'text-paper-soft hover:text-paper-accent hover:bg-paper-bg disabled:opacity-50',
};

export function Botao({
  variante = 'secundaria',
  tamanho = 'md',
  carregando,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; tamanho?: 'sm' | 'md'; carregando?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || carregando}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed',
        tamanho === 'sm' ? 'px-3 py-1.5 text-[13px]' : 'px-4 py-2.5 text-sm',
        VARIANTES[variante],
        className,
      )}
    >
      {carregando && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

type Tom = 'neutro' | 'roxo' | 'verde' | 'ambar' | 'vermelho' | 'azul';

const TONS: Record<Tom, string> = {
  neutro: 'bg-paper-bg text-paper-soft',
  roxo: 'bg-[#f0e3ff] text-paper-accent',
  verde: 'bg-[#e1f7ea] text-[#11703c]',
  ambar: 'bg-[#fff2d6] text-[#8a5200]',
  vermelho: 'bg-[#ffe3f2] text-paper-danger',
  azul: 'bg-[#e0f4ff] text-[#075985]',
};

export function Selo({ tom = 'neutro', children, className }: { tom?: Tom; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', TONS[tom], className)}>{children}</span>;
}

export function TituloPagina({ titulo, descricao, acoes }: { titulo: string; descricao?: ReactNode; acoes?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{titulo}</h1>
        {descricao && <p className="mt-1 text-sm text-paper-soft max-w-2xl">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2 nao-imprimir">{acoes}</div>}
    </header>
  );
}

export function CaixaAviso({ tom = 'erro', children }: { tom?: 'erro' | 'aviso' | 'info'; children: ReactNode }) {
  const estilo = {
    erro: 'bg-[#ffe3f2] border-paper-danger/30 text-paper-danger',
    aviso: 'bg-[#fff6e0] border-[#f0c870] text-[#6b4200]',
    info: 'bg-[#f0e3ff] border-paper-accent/20 text-paper-ink',
  }[tom];
  return (
    <div role={tom === 'erro' ? 'alert' : 'status'} className={cx('flex gap-2.5 items-start rounded-xl border px-4 py-3 text-sm', estilo)}>
      {tom !== 'info' && <AlertTriangle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />}
      <div>{children}</div>
    </div>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-paper-muted">
      <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
      {texto}
    </div>
  );
}

export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="py-14 px-6 text-center">
      <p className="font-semibold">{titulo}</p>
      {children && <p className="mt-1 text-sm text-paper-muted">{children}</p>}
    </div>
  );
}

export function Avatar({ nome, url, tamanho = 36 }: { nome: string; url?: string | null; tamanho?: number }) {
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  if (url) return <img src={url} alt="" width={tamanho} height={tamanho} referrerPolicy="no-referrer" className="rounded-full shrink-0 object-cover" style={{ width: tamanho, height: tamanho }} />;
  return (
    <span className="rounded-full shrink-0 grid place-items-center bg-[#f0e3ff] text-paper-accent font-bold" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.38 }}>
      {iniciais || '?'}
    </span>
  );
}

export function Modal({ titulo, aberto, aoFechar, children, largura = 'max-w-lg' }: { titulo: string; aberto: boolean; aoFechar: () => void; children: ReactNode; largura?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      onClose={aoFechar}
      onClick={(e) => e.target === ref.current && aoFechar()}
      className={cx('w-[calc(100%-2rem)] rounded-2xl p-0 backdrop:bg-brand-navy/60 backdrop:backdrop-blur-sm text-paper-ink', largura)}
    >
      {aberto && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <h2 className="text-lg font-extrabold">{titulo}</h2>
            <button type="button" onClick={aoFechar} className="p-1 rounded-lg text-paper-muted hover:text-paper-ink hover:bg-paper-bg" aria-label="Fechar">
              <X size={20} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Rotulo({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-[13px] font-semibold text-paper-soft mb-1.5">
      {children}
    </label>
  );
}

export const classeCampo =
  'w-full rounded-lg border border-paper-line bg-white px-3 py-2.5 text-sm text-paper-ink placeholder:text-paper-muted focus:border-paper-accent focus:outline-none focus:ring-2 focus:ring-paper-accent/20';

/** Carrega dados de uma função assíncrona, com recarga e erro. */
export function useCarregar<T>(carregar: () => Promise<T>, deps: unknown[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fn = useCallback(carregar, deps);
  const recarregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      setDados(await fn());
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar.');
    } finally {
      setCarregando(false);
    }
  }, [fn]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  return { dados, erro, carregando, recarregar, setDados };
}

const FMT_DATA_HORA = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

export function dataHora(iso: string | null | undefined): string {
  return iso ? FMT_DATA_HORA.format(new Date(iso)) : '—';
}

/** "há 5 min", "há 2 dias"… para datas recentes; a data para as antigas. */
export function haQuanto(iso: string | null | undefined): string {
  if (!iso) return '—';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86400) return `há ${Math.floor(s / 86400)} ${Math.floor(s / 86400) === 1 ? 'dia' : 'dias'}`;
  return dataHora(iso);
}
