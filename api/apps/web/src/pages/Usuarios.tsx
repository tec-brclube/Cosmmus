import { useState, type FormEvent } from 'react';
import { MailPlus, UserCheck } from 'lucide-react';
import {
  CATALOGO_PERMISSOES,
  type ConviteResumo,
  type Funcao,
  type Permissao,
  type PermissoesDoUsuario,
  type StatusUsuario,
  type TipoAjustePermissao,
  type UsuarioResumo,
} from '@cosmmus/shared';
import { useAuth } from '../auth/AuthContext';
import { api } from '../services/api';
import { EscolhaFuncoes } from '../components/EscolhaFuncoes';
import { Avatar, Botao, CaixaAviso, Cartao, Carregando, Modal, Rotulo, Selo, TituloPagina, Vazio, classeCampo, cx, dataHora, haQuanto, useCarregar } from '../components/ui';

type Aba = StatusUsuario | 'CONVITES';

const ABAS: { aba: Aba; rotulo: string }[] = [
  { aba: 'PENDENTE', rotulo: 'Aguardando aprovação' },
  { aba: 'ATIVO', rotulo: 'Ativos' },
  { aba: 'DESATIVADO', rotulo: 'Desativados' },
  { aba: 'CONVITES', rotulo: 'Convites' },
];

/** Executa uma ação da tela com o erro guardado para mostrar. */
function useAcao() {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  async function rodar(chave: string, fn: () => Promise<unknown>): Promise<boolean> {
    setOcupado(chave);
    setErro(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha.');
      return false;
    } finally {
      setOcupado(null);
    }
  }
  return { ocupado, erro, setErro, rodar };
}

export function UsuariosPage() {
  const { user } = useAuth();
  const usuarios = useCarregar(() => api.get<UsuarioResumo[]>('/usuarios'), []);
  const convites = useCarregar(() => api.get<ConviteResumo[]>('/usuarios/convites'), []);
  const funcoes = useCarregar(() => api.get<Funcao[]>('/funcoes'), []);
  const pendentes = usuarios.dados?.filter((u) => u.status === 'PENDENTE').length ?? 0;
  const [aba, setAba] = useState<Aba | null>(null);
  const abaAtual: Aba = aba ?? (pendentes > 0 ? 'PENDENTE' : 'ATIVO');
  const acao = useAcao();
  const [aprovando, setAprovando] = useState<UsuarioResumo | null>(null);
  const [gerindo, setGerindo] = useState<UsuarioResumo | null>(null);
  const [convidando, setConvidando] = useState(false);

  const recarregarTudo = async () => {
    await Promise.all([usuarios.recarregar(true), convites.recarregar(true), funcoes.recarregar(true)]);
  };

  const contagem = (a: Aba) => (a === 'CONVITES' ? (convites.dados?.length ?? 0) : (usuarios.dados?.filter((u) => u.status === a).length ?? 0));
  const lista = usuarios.dados?.filter((u) => u.status === abaAtual) ?? [];

  return (
    <>
      <TituloPagina
        titulo="Usuários"
        descricao={<>Quem entra na área administrativa. Qualquer conta @cosmmus.com pode pedir acesso entrando com o Google; quem aprova escolhe as funções.</>}
        acoes={
          <Botao variante="primaria" onClick={() => setConvidando(true)}>
            <MailPlus size={16} aria-hidden="true" />
            Convidar
          </Botao>
        }
      />
      {(usuarios.erro || acao.erro) && <div className="mb-4"><CaixaAviso>{usuarios.erro ?? acao.erro}</CaixaAviso></div>}

      <div className="flex gap-1 border-b border-paper-line mb-4 overflow-x-auto overflow-y-hidden" role="tablist">
        {ABAS.map(({ aba: a, rotulo }) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={abaAtual === a}
            onClick={() => setAba(a)}
            className={cx(
              '-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap',
              abaAtual === a ? 'border-paper-accent text-paper-accent' : 'border-transparent text-paper-soft hover:text-paper-ink',
            )}
          >
            {rotulo}
            <span className={cx('ml-2 rounded-full px-2 py-0.5 text-xs', a === 'PENDENTE' && contagem(a) > 0 ? 'bg-paper-danger text-white' : 'bg-paper-bg text-paper-muted')}>
              {contagem(a)}
            </span>
          </button>
        ))}
      </div>

      <Cartao>
        {usuarios.carregando && !usuarios.dados ? (
          <Carregando />
        ) : abaAtual === 'CONVITES' ? (
          !convites.dados?.length ? (
            <Vazio titulo="Nenhum convite em aberto.">O convite deixa a pessoa entrar já com as funções escolhidas, sem esperar aprovação.</Vazio>
          ) : (
            <ul className="divide-y divide-paper-line">
              {convites.dados.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.email}</p>
                    <p className="text-xs text-paper-muted">
                      Convidado {haQuanto(c.criadoEm)}
                      {c.criadoPor ? ` por ${c.criadoPor}` : ''} · vale até {dataHora(c.expiraEm)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">{c.funcoes.map((f) => <Selo key={f.slug} tom="roxo">{f.nome}</Selo>)}</div>
                  <Botao
                    tamanho="sm"
                    variante="perigo"
                    carregando={acao.ocupado === c.id}
                    onClick={() => void acao.rodar(c.id, () => api.delete(`/usuarios/convites/${c.id}`)).then((ok) => { if (ok) void convites.recarregar(true); })}
                  >
                    Cancelar
                  </Botao>
                </li>
              ))}
            </ul>
          )
        ) : lista.length === 0 ? (
          <Vazio titulo={abaAtual === 'PENDENTE' ? 'Ninguém aguardando aprovação.' : abaAtual === 'ATIVO' ? 'Ninguém ativo.' : 'Ninguém desativado.'} />
        ) : (
          <ul className="divide-y divide-paper-line">
            {lista.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <Avatar nome={u.nome} url={u.avatarUrl} tamanho={40} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {u.nome}
                    {u.id === user?.id && <span className="ml-2 text-xs font-normal text-paper-muted">(você)</span>}
                  </p>
                  <p className="text-sm text-paper-soft truncate">{u.email}</p>
                  <p className="text-xs text-paper-muted">
                    {u.status === 'PENDENTE' ? `Pediu acesso ${haQuanto(u.criadoEm)}` : u.status === 'DESATIVADO' ? `Desativado ${haQuanto(u.statusAlteradoEm)}` : `Último acesso ${haQuanto(u.ultimoLoginEm)}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {u.funcoes.map((f) => (
                    <Selo key={f.slug} tom={f.ativo ? 'roxo' : 'neutro'}>
                      {f.nome}
                      {!f.ativo && ' (inativa)'}
                    </Selo>
                  ))}
                </div>
                <div className="flex gap-2">
                  {u.status === 'PENDENTE' && (
                    <>
                      <Botao tamanho="sm" variante="primaria" onClick={() => setAprovando(u)}>
                        <UserCheck size={15} aria-hidden="true" />
                        Aprovar
                      </Botao>
                      <Botao
                        tamanho="sm"
                        variante="perigo"
                        carregando={acao.ocupado === u.id}
                        onClick={() =>
                          confirm(`Recusar o acesso de ${u.nome}? A pessoa fica na lista de desativados.`) &&
                          void acao.rodar(u.id, () => api.post(`/usuarios/${u.id}/desativar`)).then((ok) => { if (ok) void usuarios.recarregar(true); })
                        }
                      >
                        Recusar
                      </Botao>
                    </>
                  )}
                  {u.status === 'ATIVO' && (
                    <Botao tamanho="sm" onClick={() => setGerindo(u)}>
                      Gerenciar
                    </Botao>
                  )}
                  {u.status === 'DESATIVADO' && (
                    <Botao
                      tamanho="sm"
                      carregando={acao.ocupado === u.id}
                      onClick={() => void acao.rodar(u.id, () => api.post(`/usuarios/${u.id}/reativar`)).then((ok) => { if (ok) void usuarios.recarregar(true); })}
                    >
                      Reativar
                    </Botao>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      {aprovando && (
        <AprovarModal usuario={aprovando} funcoes={funcoes.dados ?? []} aoFechar={() => setAprovando(null)} aoConcluir={() => void recarregarTudo()} />
      )}
      {gerindo && <GerirModal usuario={gerindo} funcoes={funcoes.dados ?? []} aoFechar={() => setGerindo(null)} aoMudar={() => void recarregarTudo()} />}
      {convidando && <ConvidarModal funcoes={funcoes.dados ?? []} aoFechar={() => setConvidando(false)} aoConcluir={() => { setAba('CONVITES'); void convites.recarregar(true); }} />}
    </>
  );
}

function AprovarModal({ usuario, funcoes, aoFechar, aoConcluir }: { usuario: UsuarioResumo; funcoes: Funcao[]; aoFechar: () => void; aoConcluir: () => void }) {
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const acao = useAcao();
  return (
    <Modal titulo={`Aprovar ${usuario.nome}`} aberto aoFechar={aoFechar}>
      <p className="text-sm text-paper-soft mb-4">
        {usuario.email}. Escolha ao menos uma função — sem função, a pessoa entra e não vê nada.
      </p>
      <EscolhaFuncoes funcoes={funcoes} marcadas={marcadas} aoMudar={setMarcadas} />
      {acao.erro && <div className="mt-4"><CaixaAviso>{acao.erro}</CaixaAviso></div>}
      <div className="mt-6 flex justify-end gap-2">
        <Botao variante="discreta" onClick={aoFechar}>Cancelar</Botao>
        <Botao
          variante="primaria"
          disabled={!marcadas.length}
          carregando={!!acao.ocupado}
          onClick={() => void acao.rodar('aprovar', () => api.post(`/usuarios/${usuario.id}/aprovar`, { funcoesSlug: marcadas })).then((ok) => ok && (aoConcluir(), aoFechar()))}
        >
          Aprovar acesso
        </Botao>
      </div>
    </Modal>
  );
}

function ConvidarModal({ funcoes, aoFechar, aoConcluir }: { funcoes: Funcao[]; aoFechar: () => void; aoConcluir: () => void }) {
  const [email, setEmail] = useState('');
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const acao = useAcao();
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void acao.rodar('convidar', () => api.post('/usuarios/convites', { email, funcoesSlug: marcadas })).then((ok) => ok && (aoConcluir(), aoFechar()));
  };
  return (
    <Modal titulo="Convidar para a área administrativa" aberto aoFechar={aoFechar}>
      <form onSubmit={enviar}>
        <p className="text-sm text-paper-soft mb-4">
          Nenhum e-mail é enviado: avise a pessoa. Quando ela entrar com o Google, já entra com as funções escolhidas. O convite vale 7 dias.
        </p>
        <Rotulo htmlFor="convite-email">E-mail</Rotulo>
        <input id="convite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@cosmmus.com" className={classeCampo} />
        <p className="mt-5 mb-2 text-[13px] font-semibold text-paper-soft">Funções</p>
        <EscolhaFuncoes funcoes={funcoes} marcadas={marcadas} aoMudar={setMarcadas} />
        {acao.erro && <div className="mt-4"><CaixaAviso>{acao.erro}</CaixaAviso></div>}
        <div className="mt-6 flex justify-end gap-2">
          <Botao variante="discreta" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit" variante="primaria" disabled={!marcadas.length || !email} carregando={!!acao.ocupado}>
            Convidar
          </Botao>
        </div>
      </form>
    </Modal>
  );
}

const ROTULO = new Map(CATALOGO_PERMISSOES.map((p) => [p.chave as string, p]));

function GerirModal({ usuario, funcoes, aoFechar, aoMudar }: { usuario: UsuarioResumo; funcoes: Funcao[]; aoFechar: () => void; aoMudar: () => void }) {
  const { user } = useAuth();
  const eu = usuario.id === user?.id;
  const permissoes = useCarregar(() => api.get<PermissoesDoUsuario>(`/usuarios/${usuario.id}/permissoes`), [usuario.id]);
  const jaTinha = usuario.funcoes.map((f) => f.slug);
  const [marcadas, setMarcadas] = useState<string[]>(jaTinha);
  const [ajustes, setAjustes] = useState<Record<string, TipoAjustePermissao | ''> | null>(null);
  const acao = useAcao();
  const [ok, setOk] = useState<string | null>(null);

  const ajustesAtuais: Record<string, TipoAjustePermissao | ''> =
    ajustes ?? Object.fromEntries((permissoes.dados?.ajustes ?? []).map((a) => [a.permissao, a.tipo]));
  const funcoesMudaram = marcadas.slice().sort().join() !== jaTinha.slice().sort().join();

  const salvarFuncoes = () =>
    void acao.rodar('funcoes', () => api.put(`/usuarios/${usuario.id}/funcoes`, { funcoesSlug: marcadas })).then(async (sucesso) => {
      if (!sucesso) return;
      setOk('Funções salvas.');
      aoMudar();
      await permissoes.recarregar(true);
    });

  const salvarAjustes = () =>
    void acao
      .rodar('ajustes', () =>
        api.put<PermissoesDoUsuario>(`/usuarios/${usuario.id}/permissoes/ajustes`, {
          ajustes: Object.entries(ajustesAtuais)
            .filter(([, tipo]) => tipo)
            .map(([permissao, tipo]) => ({ permissao: permissao as Permissao, tipo })),
        }),
      )
      .then(async (sucesso) => {
        if (!sucesso) return;
        setOk('Permissões salvas.');
        setAjustes(null);
        await permissoes.recarregar(true);
      });

  return (
    <Modal titulo={usuario.nome} aberto aoFechar={aoFechar} largura="max-w-2xl">
      <p className="text-sm text-paper-soft -mt-3 mb-5">{usuario.email}</p>
      {eu && <div className="mb-5"><CaixaAviso tom="info">Este é o seu acesso. Ninguém muda as próprias funções nem as próprias permissões — peça a outro administrador.</CaixaAviso></div>}
      {acao.erro && <div className="mb-4"><CaixaAviso>{acao.erro}</CaixaAviso></div>}
      {ok && !acao.erro && <div className="mb-4"><CaixaAviso tom="info">{ok}</CaixaAviso></div>}

      <h3 className="font-bold mb-2">Funções</h3>
      <fieldset disabled={eu}>
        <EscolhaFuncoes funcoes={funcoes} marcadas={marcadas} aoMudar={(m) => { setMarcadas(m); setOk(null); }} jaTinha={jaTinha} />
      </fieldset>
      {!eu && (
        <div className="mt-3 flex justify-end">
          <Botao variante="primaria" tamanho="sm" disabled={!funcoesMudaram} carregando={acao.ocupado === 'funcoes'} onClick={salvarFuncoes}>
            Salvar funções
          </Botao>
        </div>
      )}

      <h3 className="font-bold mt-6 mb-1">O que pode</h3>
      <p className="text-xs text-paper-muted mb-3">
        O que vem das funções, com ajustes só para esta pessoa: conceder uma permissão a mais ou retirar uma que a função dá.
      </p>
      {!permissoes.dados ? (
        <Carregando />
      ) : permissoes.dados.tudo ? (
        <CaixaAviso tom="info">Administrador: tem todas as permissões, sempre.</CaixaAviso>
      ) : (
        <>
          <ul className="divide-y divide-paper-line rounded-xl border border-paper-line">
            {permissoes.dados.efetivas.map((e) => {
              const p = ROTULO.get(e.permissao)!;
              const ajuste = ajustesAtuais[e.permissao] ?? '';
              const pode = ajuste === 'CONCEDIDA' ? true : ajuste === 'RETIRADA' ? false : e.dasFuncoes.length > 0;
              return (
                <li key={e.permissao} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className={cx('w-2 h-2 rounded-full shrink-0', pode ? 'bg-[#11a35a]' : 'bg-paper-line')} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {p.rotulo} <span className="font-normal text-paper-muted">· {p.area}</span>
                    </p>
                    <p className="text-xs text-paper-muted">{e.dasFuncoes.length ? `Pela função ${e.dasFuncoes.join(', ')}` : 'Nenhuma função dá'}</p>
                  </div>
                  <select
                    aria-label={`Ajuste de ${p.rotulo}`}
                    disabled={!permissoes.dados!.podeAjustar}
                    value={ajuste}
                    onChange={(ev) => {
                      setAjustes({ ...ajustesAtuais, [e.permissao]: ev.target.value as TipoAjustePermissao | '' });
                      setOk(null);
                    }}
                    className={cx(classeCampo, '!w-auto py-1.5 text-[13px]')}
                  >
                    <option value="">Como a função</option>
                    <option value="CONCEDIDA">Conceder</option>
                    <option value="RETIRADA">Retirar</option>
                  </select>
                </li>
              );
            })}
          </ul>
          {permissoes.dados.podeAjustar && (
            <div className="mt-3 flex justify-end">
              <Botao variante="primaria" tamanho="sm" disabled={ajustes === null} carregando={acao.ocupado === 'ajustes'} onClick={salvarAjustes}>
                Salvar permissões
              </Botao>
            </div>
          )}
        </>
      )}

      {!eu && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-paper-danger/20 bg-[#fff5fa] px-4 py-3">
          <p className="text-sm text-paper-soft">Desativar tira o acesso na hora. O histórico continua.</p>
          <Botao
            variante="perigo"
            tamanho="sm"
            carregando={acao.ocupado === 'desativar'}
            onClick={() =>
              confirm(`Desativar o acesso de ${usuario.nome}?`) &&
              void acao.rodar('desativar', () => api.post(`/usuarios/${usuario.id}/desativar`)).then((sucesso) => sucesso && (aoMudar(), aoFechar()))
            }
          >
            Desativar acesso
          </Botao>
        </div>
      )}
    </Modal>
  );
}
