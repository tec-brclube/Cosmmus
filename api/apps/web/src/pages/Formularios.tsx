import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { FORMULARIOS, type ListaRespostas, type ResumoFormularios, type StatusRespostaFormulario } from '@cosmmus/shared';
import { usePode } from '../auth/AuthContext';
import { api, baixar } from '../services/api';
import { Botao, CaixaAviso, Cartao, Carregando, Selo, TituloPagina, Vazio, classeCampo, cx, dataHora, useCarregar } from '../components/ui';

export function SeloStatus({ status, etapa }: { status: StatusRespostaFormulario; etapa?: string | null }) {
  return status === 'CONCLUIDA' ? (
    <Selo tom="verde">Concluído</Selo>
  ) : (
    <Selo tom="ambar">Em preenchimento{etapa ? ` · ${etapa}` : ''}</Selo>
  );
}

const STATUS: { valor: '' | StatusRespostaFormulario; rotulo: string }[] = [
  { valor: '', rotulo: 'Todos' },
  { valor: 'CONCLUIDA', rotulo: 'Concluídos' },
  { valor: 'EM_PREENCHIMENTO', rotulo: 'Em preenchimento' },
];

export function FormulariosPage() {
  const podeExportar = usePode('formularios.exportar');
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tipo = params.get('tipo') ?? '';
  const status = (params.get('status') ?? '') as '' | StatusRespostaFormulario;
  const busca = params.get('busca') ?? '';
  const pagina = Math.max(1, Number(params.get('pagina')) || 1);
  const [textoBusca, setTextoBusca] = useState(busca);
  const [exportando, setExportando] = useState(false);
  const [erroExportar, setErroExportar] = useState<string | null>(null);

  const mudar = (novos: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(novos)) (v ? p.set(k, v) : p.delete(k));
    if (!('pagina' in novos)) p.delete('pagina');
    setParams(p, { replace: true });
  };

  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    if (textoBusca === busca) return;
    const t = setTimeout(() => mudar({ busca: textoBusca.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textoBusca]);

  const filtro = new URLSearchParams({ ...(tipo && { tipo }), ...(status && { status }), ...(busca && { busca }) });
  const resumo = useCarregar(() => api.get<ResumoFormularios>('/formularios/resumo'), []);
  const lista = useCarregar(
    () => api.get<ListaRespostas>(`/formularios/respostas?${new URLSearchParams({ ...Object.fromEntries(filtro), pagina: String(pagina) })}`),
    [tipo, status, busca, pagina],
  );
  const paginas = lista.dados ? Math.max(1, Math.ceil(lista.dados.total / lista.dados.porPagina)) : 1;

  async function exportar() {
    setExportando(true);
    setErroExportar(null);
    try {
      await baixar(`/formularios/exportar?${filtro}`, 'formularios.csv');
    } catch (e) {
      setErroExportar(e instanceof Error ? e.message : 'Falha ao exportar.');
    } finally {
      setExportando(false);
    }
  }

  return (
    <>
      <TituloPagina
        titulo="Formulários"
        descricao="Tudo o que foi preenchido nos formulários do site, inclusive quem começou e não terminou."
        acoes={
          podeExportar && (
            <Botao onClick={() => void exportar()} carregando={exportando}>
              <Download size={16} aria-hidden="true" />
              Exportar planilha
            </Botao>
          )
        }
      />
      {erroExportar && <div className="mb-4"><CaixaAviso>{erroExportar}</CaixaAviso></div>}

      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        {(resumo.dados?.formularios ?? Object.entries(FORMULARIOS).map(([t, f]) => ({ tipo: t, formulario: f, concluidas: 0, emPreenchimento: 0, ultimos7Dias: 0 }))).map((f) => {
          const ativo = tipo === f.tipo;
          return (
            <button
              key={f.tipo}
              type="button"
              onClick={() => mudar({ tipo: ativo ? '' : f.tipo })}
              aria-pressed={ativo}
              className={cx(
                'text-left rounded-2xl border bg-white p-4 transition-colors',
                ativo ? 'border-paper-accent ring-2 ring-paper-accent/15' : 'border-paper-line hover:border-paper-accent/50',
              )}
            >
              <p className="text-[13px] font-semibold text-paper-soft">{f.formulario}</p>
              <p className="mt-2 text-3xl font-extrabold tracking-tight">{resumo.dados ? f.concluidas : '–'}</p>
              <p className="text-xs text-paper-muted">
                concluídos · {f.emPreenchimento} em preenchimento · {f.ultimos7Dias} nos últimos 7 dias
              </p>
            </button>
          );
        })}
      </div>

      <Cartao>
        <div className="flex flex-wrap items-center gap-3 border-b border-paper-line p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-paper-muted" aria-hidden="true" />
            <input
              type="search"
              value={textoBusca}
              onChange={(e) => setTextoBusca(e.target.value)}
              placeholder="Buscar por nome, e-mail, telefone, organização ou protocolo"
              aria-label="Buscar"
              className={cx(classeCampo, 'pl-9')}
            />
          </div>
          <select value={tipo} onChange={(e) => mudar({ tipo: e.target.value })} aria-label="Formulário" className={cx(classeCampo, '!w-auto')}>
            <option value="">Todos os formulários</option>
            {Object.entries(FORMULARIOS).map(([t, f]) => (
              <option key={t} value={t}>
                {f}
              </option>
            ))}
          </select>
          <div className="flex rounded-lg border border-paper-line p-0.5" role="group" aria-label="Situação">
            {STATUS.map((s) => (
              <button
                key={s.rotulo}
                type="button"
                onClick={() => mudar({ status: s.valor })}
                aria-pressed={status === s.valor}
                className={cx('rounded-md px-3 py-1.5 text-[13px] font-semibold', status === s.valor ? 'bg-paper-accent text-white' : 'text-paper-soft hover:text-paper-ink')}
              >
                {s.rotulo}
              </button>
            ))}
          </div>
        </div>

        {lista.erro && <div className="p-4"><CaixaAviso>{lista.erro}</CaixaAviso></div>}
        {lista.carregando && !lista.dados ? (
          <Carregando />
        ) : lista.dados && lista.dados.itens.length === 0 ? (
          <Vazio titulo="Nenhuma resposta encontrada.">{tipo || status || busca ? 'Tente outro filtro.' : 'Quando alguém preencher um formulário do site, ele aparece aqui.'}</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-paper-muted border-b border-paper-line">
                  <th className="px-4 py-3 font-semibold">Início</th>
                  <th className="px-4 py-3 font-semibold">Quem preencheu</th>
                  <th className="px-4 py-3 font-semibold">Contato</th>
                  <th className="px-4 py-3 font-semibold">Formulário</th>
                  <th className="px-4 py-3 font-semibold">Situação</th>
                </tr>
              </thead>
              <tbody className={cx(lista.carregando && 'opacity-60')}>
                {lista.dados?.itens.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => nav(`/formularios/${r.id}`)}
                    className="border-b border-paper-line last:border-0 hover:bg-paper-bg/60 cursor-pointer align-top"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-paper-soft">{dataHora(r.iniciadoEm)}</td>
                    <td className="px-4 py-3">
                      <Link to={`/formularios/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:text-paper-accent">
                        {r.nome ?? <span className="text-paper-muted font-normal">Sem nome</span>}
                      </Link>
                      {r.organizacao && <p className="text-xs text-paper-muted">{r.organizacao}</p>}
                    </td>
                    <td className="px-4 py-3 text-paper-soft">
                      {r.email && <p className="truncate max-w-[220px]">{r.email}</p>}
                      {r.telefone && <p className="whitespace-nowrap">{r.telefone}</p>}
                      {!r.email && !r.telefone && '—'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="whitespace-nowrap">{r.formulario}</p>
                      <p className="font-mono text-xs text-paper-muted">{r.protocolo}</p>
                    </td>
                    <td className="px-4 py-3">
                      <SeloStatus status={r.status} etapa={r.etapa} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {lista.dados && lista.dados.total > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-paper-line px-4 py-3 text-sm text-paper-soft">
            <span>
              {lista.dados.total} {lista.dados.total === 1 ? 'resposta' : 'respostas'}
            </span>
            {paginas > 1 && (
              <div className="flex items-center gap-2">
                <Botao tamanho="sm" variante="discreta" disabled={pagina <= 1} onClick={() => mudar({ pagina: String(pagina - 1) })} aria-label="Página anterior">
                  <ChevronLeft size={16} />
                </Botao>
                <span>
                  Página {pagina} de {paginas}
                </span>
                <Botao tamanho="sm" variante="discreta" disabled={pagina >= paginas} onClick={() => mudar({ pagina: String(pagina + 1) })} aria-label="Próxima página">
                  <ChevronRight size={16} />
                </Botao>
              </div>
            )}
          </div>
        )}
      </Cartao>
    </>
  );
}
