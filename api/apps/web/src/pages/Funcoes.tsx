import { useState } from 'react';
import { Plus } from 'lucide-react';
import { CATALOGO_PERMISSOES, type Funcao, type Permissao } from '@cosmmus/shared';
import { api } from '../services/api';
import { Botao, CaixaAviso, Cartao, Carregando, Modal, Rotulo, Selo, TituloPagina, classeCampo, cx, useCarregar } from '../components/ui';

const AREAS = [...new Set(CATALOGO_PERMISSOES.map((p) => p.area))];
const ROTULO = new Map<string, string>(CATALOGO_PERMISSOES.map((p) => [p.chave, p.rotulo]));

export function FuncoesPage() {
  const funcoes = useCarregar(() => api.get<Funcao[]>('/funcoes'), []);
  const [editando, setEditando] = useState<Funcao | 'nova' | null>(null);

  return (
    <>
      <TituloPagina
        titulo="Funções"
        descricao="Cada função é um conjunto de permissões. As pessoas recebem uma ou mais funções na tela de Usuários."
        acoes={
          <Botao variante="primaria" onClick={() => setEditando('nova')}>
            <Plus size={16} aria-hidden="true" />
            Nova função
          </Botao>
        }
      />
      {funcoes.erro && <div className="mb-4"><CaixaAviso>{funcoes.erro}</CaixaAviso></div>}
      {!funcoes.dados ? (
        funcoes.carregando && <Carregando />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {funcoes.dados.map((f) => (
            <Cartao key={f.id} className={cx('p-5 flex flex-col gap-3', !f.ativo && 'opacity-70')}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold flex flex-wrap items-center gap-2">
                    {f.nome}
                    {f.sistema && <Selo tom="roxo">Tem tudo</Selo>}
                    {!f.ativo && <Selo>Inativa</Selo>}
                  </h2>
                  {f.descricao && <p className="text-sm text-paper-soft mt-0.5">{f.descricao}</p>}
                </div>
                <span className="text-xs text-paper-muted whitespace-nowrap">
                  {f.pessoas} {f.pessoas === 1 ? 'pessoa' : 'pessoas'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {f.sistema ? (
                  <span className="text-xs text-paper-muted">Todas as permissões, sempre. Não se edita.</span>
                ) : f.permissoes.length ? (
                  f.permissoes.map((p) => <Selo key={p}>{ROTULO.get(p) ?? p}</Selo>)
                ) : (
                  <span className="text-xs text-paper-muted">Nenhuma permissão marcada.</span>
                )}
              </div>
              {!f.sistema && (
                <div className="mt-auto">
                  <Botao tamanho="sm" onClick={() => setEditando(f)}>
                    Editar
                  </Botao>
                </div>
              )}
            </Cartao>
          ))}
        </div>
      )}
      {editando && <EditarFuncao funcao={editando === 'nova' ? null : editando} aoFechar={() => setEditando(null)} aoSalvar={() => void funcoes.recarregar(true)} />}
    </>
  );
}

function EditarFuncao({ funcao, aoFechar, aoSalvar }: { funcao: Funcao | null; aoFechar: () => void; aoSalvar: () => void }) {
  const [nome, setNome] = useState(funcao?.nome ?? '');
  const [descricao, setDescricao] = useState(funcao?.descricao ?? '');
  const [permissoes, setPermissoes] = useState<Permissao[]>(funcao?.permissoes ?? []);
  const [ativo, setAtivo] = useState(funcao?.ativo ?? true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      if (funcao) await api.patch(`/funcoes/${funcao.id}`, { nome, descricao, permissoes, ativo });
      else await api.post('/funcoes', { nome, descricao, permissoes });
      aoSalvar();
      aoFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={funcao ? `Editar ${funcao.nome}` : 'Nova função'} aberto aoFechar={aoFechar} largura="max-w-xl">
      <div className="grid gap-4">
        <div>
          <Rotulo htmlFor="funcao-nome">Nome</Rotulo>
          <input id="funcao-nome" value={nome} onChange={(e) => setNome(e.target.value)} className={classeCampo} placeholder="Ex.: Comercial" maxLength={60} />
        </div>
        <div>
          <Rotulo htmlFor="funcao-desc">Descrição</Rotulo>
          <input id="funcao-desc" value={descricao} onChange={(e) => setDescricao(e.target.value)} className={classeCampo} placeholder="Para que serve (opcional)" maxLength={200} />
        </div>
        {AREAS.map((area) => (
          <fieldset key={area}>
            <legend className="text-[13px] font-semibold text-paper-soft mb-2">{area}</legend>
            <div className="grid gap-2">
              {CATALOGO_PERMISSOES.filter((p) => p.area === area).map((p) => (
                <label key={p.chave} className="flex gap-3 items-start rounded-xl border border-paper-line px-3.5 py-3 cursor-pointer hover:border-paper-accent/40">
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 accent-paper-accent"
                    checked={permissoes.includes(p.chave)}
                    onChange={(e) => setPermissoes(e.target.checked ? [...permissoes, p.chave] : permissoes.filter((x) => x !== p.chave))}
                  />
                  <span>
                    <span className="block text-sm font-semibold">{p.rotulo}</span>
                    <span className="block text-xs text-paper-muted">{p.descricao}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {funcao && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="w-4 h-4 accent-paper-accent" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
            Ativa <span className="text-paper-muted">— inativa some da escolha e deixa de dar permissão a quem a tem.</span>
          </label>
        )}
        {erro && <CaixaAviso>{erro}</CaixaAviso>}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Botao variante="discreta" onClick={aoFechar}>Cancelar</Botao>
        <Botao variante="primaria" carregando={salvando} disabled={nome.trim().length < 2} onClick={() => void salvar()}>
          Salvar
        </Botao>
      </div>
    </Modal>
  );
}
