import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import {
  MAX_MENSAGEM,
  VARIAVEIS_MENSAGEM,
  montarMensagem,
  variaveisDesconhecidas,
  type MensagemConfirmacaoResumo,
} from '@cosmmus/shared';
import { api } from '../services/api';
import { podeNa, useAuth } from '../auth/AuthContext';
import { BalaoWhatsapp } from '../components/BalaoWhatsapp';
import { Botao, CaixaAviso, Cartao, Carregando, Selo, TituloPagina, cx, dataHora, useCarregar } from '../components/ui';

/** O protocolo de exemplo da prévia (o mesmo formato que o site gera). */
const exemplo = (m: MensagemConfirmacaoResumo, comNome: boolean) => ({
  formulario: m.formulario,
  protocolo: `${m.tipo}-20261211-A1B2`,
  nome: comNome ? 'Maria' : '',
});

export function MensagensPage() {
  const { user } = useAuth();
  const podeEditar = podeNa(user, 'config.mensagens');
  const lista = useCarregar(() => api.get<MensagemConfirmacaoResumo[]>('/confirmacoes/mensagens'), []);
  const [tipo, setTipo] = useState<string | null>(null);
  /** O que está sendo digitado, por formulário: trocar de aba não perde nada. */
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({});
  const [comNome, setComNome] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tom: 'erro' | 'info'; texto: string } | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  const mensagens = lista.dados ?? [];
  const atual = mensagens.find((m) => m.tipo === tipo) ?? mensagens[0];
  useEffect(() => {
    if (!tipo && mensagens[0]) setTipo(mensagens[0].tipo);
  }, [tipo, mensagens]);

  const alterado = (m: MensagemConfirmacaoResumo) => rascunhos[m.tipo] !== undefined && rascunhos[m.tipo] !== m.texto;

  // Sair da página com texto não salvo pergunta antes.
  const algumAlterado = mensagens.some(alterado);
  useEffect(() => {
    if (!algumAlterado) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [algumAlterado]);

  if (!atual) {
    return (
      <>
        <TituloPagina titulo="Mensagens de confirmação" />
        {lista.erro ? <CaixaAviso>{lista.erro}</CaixaAviso> : <Carregando />}
      </>
    );
  }

  const texto = rascunhos[atual.tipo] ?? atual.texto;
  const erradas = variaveisDesconhecidas(texto);
  const semProtocolo = !texto.includes('{protocolo}');
  const longo = texto.trim().length > MAX_MENSAGEM;
  const curto = texto.trim().length < 10;

  function escrever(valor: string) {
    setAviso(null);
    setRascunhos((r) => ({ ...r, [atual!.tipo]: valor }));
  }

  /** Põe a variável onde está o cursor. */
  function inserir(chave: string) {
    const el = campo.current;
    const ins = `{${chave}}`;
    if (!el) return escrever(texto + ins);
    const ini = el.selectionStart ?? texto.length;
    const fim = el.selectionEnd ?? texto.length;
    escrever(texto.slice(0, ini) + ins + texto.slice(fim));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(ini + ins.length, ini + ins.length);
    });
  }

  function aposSalvar(nova: MensagemConfirmacaoResumo, msg: string) {
    lista.setDados(mensagens.map((m) => (m.tipo === nova.tipo ? nova : m)));
    setRascunhos((r) => {
      const { [nova.tipo]: _, ...resto } = r;
      return resto;
    });
    setAviso({ tom: 'info', texto: msg });
  }

  async function salvar() {
    setSalvando(true);
    setAviso(null);
    try {
      const nova = await api.put<MensagemConfirmacaoResumo>(`/confirmacoes/mensagens/${atual!.tipo}`, { texto });
      aposSalvar(nova, 'Mensagem salva. Vale para as próximas confirmações deste formulário.');
    } catch (e) {
      setAviso({ tom: 'erro', texto: e instanceof Error ? e.message : 'Falha ao salvar.' });
    } finally {
      setSalvando(false);
    }
  }

  async function restaurar() {
    if (!confirm(`Voltar a mensagem de "${atual!.formulario}" ao texto padrão? O texto atual será perdido.`)) return;
    setSalvando(true);
    setAviso(null);
    try {
      const nova = await api.delete<MensagemConfirmacaoResumo>(`/confirmacoes/mensagens/${atual!.tipo}`);
      aposSalvar(nova, 'Mensagem de volta ao padrão.');
    } catch (e) {
      setAviso({ tom: 'erro', texto: e instanceof Error ? e.message : 'Falha ao restaurar.' });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <TituloPagina
        titulo="Mensagens de confirmação"
        descricao="O que cada formulário manda pelo WhatsApp a quem o conclui. A mudança vale para as próximas confirmações; o que já está na fila sai com o texto antigo."
      />

      <div role="tablist" aria-label="Formulário" className="mb-5 flex flex-wrap gap-2">
        {mensagens.map((m) => (
          <button
            key={m.tipo}
            role="tab"
            type="button"
            aria-selected={m.tipo === atual.tipo}
            onClick={() => {
              setTipo(m.tipo);
              setAviso(null);
            }}
            className={cx(
              'rounded-full border px-4 py-2 text-sm font-semibold transition-colors',
              m.tipo === atual.tipo
                ? 'border-paper-accent bg-paper-accent text-white'
                : 'border-paper-line bg-white text-paper-soft hover:border-paper-accent',
            )}
          >
            {m.formulario}
            {alterado(m) && <span className="ml-1.5" aria-label="(não salvo)">•</span>}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start">
        <Cartao className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-bold">{atual.formulario}</h2>
            {atual.personalizada ? (
              <Selo tom="azul">Personalizada</Selo>
            ) : (
              <Selo>Texto padrão</Selo>
            )}
          </div>

          <label htmlFor="texto-mensagem" className="sr-only">
            Texto da mensagem de {atual.formulario}
          </label>
          <textarea
            id="texto-mensagem"
            ref={campo}
            value={texto}
            onChange={(e) => escrever(e.target.value)}
            readOnly={!podeEditar}
            rows={14}
            spellCheck
            className={cx(
              'w-full rounded-xl border bg-white px-4 py-3 font-mono text-[13px] leading-relaxed outline-none focus:ring-2 focus:ring-paper-accent/30',
              erradas.length || longo ? 'border-paper-danger' : 'border-paper-line focus:border-paper-accent',
              !podeEditar && 'bg-paper-bg text-paper-soft',
            )}
          />
          <div className="mt-1 flex justify-between text-xs text-paper-muted">
            <span>*negrito* · _itálico_ · ~riscado~</span>
            <span className={cx(longo && 'text-paper-danger font-semibold')}>
              {texto.trim().length} / {MAX_MENSAGEM}
            </span>
          </div>

          {podeEditar && (
            <div className="mt-4">
              <p className="text-xs font-semibold text-paper-muted mb-2">Inserir no texto</p>
              <div className="flex flex-wrap gap-2">
                {VARIAVEIS_MENSAGEM.map((v) => (
                  <button
                    key={v.chave}
                    type="button"
                    onClick={() => inserir(v.chave)}
                    title={v.descricao}
                    aria-label={`Inserir {${v.chave}}`}
                    className="rounded-lg border border-paper-line bg-paper-bg px-2.5 py-1 font-mono text-xs hover:border-paper-accent"
                  >
                    {`{${v.chave}}`}
                  </button>
                ))}
              </div>
              <ul className="mt-2 space-y-0.5 text-xs text-paper-soft">
                {VARIAVEIS_MENSAGEM.map((v) => (
                  <li key={v.chave}>
                    <code className="font-mono">{`{${v.chave}}`}</code> — {v.descricao}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 space-y-2">
            {erradas.length > 0 && (
              <CaixaAviso>
                Variável desconhecida: {erradas.map((v) => `{${v}}`).join(', ')}. Use só as da lista acima.
              </CaixaAviso>
            )}
            {semProtocolo && !erradas.length && (
              <CaixaAviso tom="aviso">A mensagem não tem o {'{protocolo}'}: a pessoa não vai ter o número para consultar depois.</CaixaAviso>
            )}
            {aviso && <CaixaAviso tom={aviso.tom}>{aviso.texto}</CaixaAviso>}
          </div>

          {podeEditar ? (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Botao
                variante="primaria"
                onClick={() => void salvar()}
                carregando={salvando}
                disabled={!alterado(atual) || erradas.length > 0 || longo || curto}
              >
                <Save size={16} aria-hidden="true" />
                Salvar
              </Botao>
              {alterado(atual) && (
                <Botao onClick={() => escrever(atual.texto)} disabled={salvando}>
                  Descartar alterações
                </Botao>
              )}
              {atual.personalizada && (
                <Botao variante="perigo" onClick={() => void restaurar()} disabled={salvando} className="ml-auto">
                  <RotateCcw size={16} aria-hidden="true" />
                  Restaurar padrão
                </Botao>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-paper-muted">Você pode ver as mensagens, mas editar precisa da permissão "Editar mensagens de confirmação".</p>
          )}

          {atual.atualizadoEm && (
            <p className="mt-4 text-xs text-paper-muted">
              Alterada em {dataHora(atual.atualizadoEm)}
              {atual.atualizadoPor ? ` por ${atual.atualizadoPor}` : ''}.
            </p>
          )}
        </Cartao>

        <Cartao className="p-6 lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="font-bold">Prévia</h2>
            <label className="flex items-center gap-2 text-xs text-paper-soft cursor-pointer">
              <input type="checkbox" checked={comNome} onChange={(e) => setComNome(e.target.checked)} className="accent-paper-accent" />
              Pessoa informou o nome
            </label>
          </div>
          <BalaoWhatsapp texto={montarMensagem(texto, exemplo(atual, comNome))} />
          <p className="mt-3 text-xs text-paper-muted">
            Com dados de exemplo. Para receber de verdade, use "Enviar mensagem de teste" na tela do WhatsApp.
          </p>
        </Cartao>
      </div>
    </>
  );
}
