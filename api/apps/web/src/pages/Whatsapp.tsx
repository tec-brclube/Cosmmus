import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Send, Smartphone } from 'lucide-react';
import { montarMensagem, type MensagemConfirmacaoResumo, type EstadoWhatsappWeb, type PainelConfirmacoes, type StatusConexaoWhatsappWeb, type StatusEnvioConfirmacao } from '@cosmmus/shared';
import { api } from '../services/api';
import { BalaoWhatsapp } from '../components/BalaoWhatsapp';
import { Botao, CaixaAviso, Cartao, Carregando, Rotulo, Selo, TituloPagina, Vazio, classeCampo, dataHora, haQuanto, useCarregar } from '../components/ui';

const CONEXAO: Record<StatusConexaoWhatsappWeb, { rotulo: string; tom: 'verde' | 'ambar' | 'vermelho' | 'neutro' }> = {
  CONECTADO: { rotulo: 'Conectado', tom: 'verde' },
  AGUARDANDO_QR: { rotulo: 'Aguardando leitura do QR code', tom: 'ambar' },
  CAIU: { rotulo: 'Conexão caiu — tentando voltar', tom: 'vermelho' },
  DESCONECTADO: { rotulo: 'Desconectado', tom: 'neutro' },
};

const ENVIO: Record<StatusEnvioConfirmacao, { rotulo: string; tom: 'verde' | 'ambar' | 'vermelho' | 'neutro' | 'azul' }> = {
  PENDENTE: { rotulo: 'Na fila', tom: 'neutro' },
  ENVIADA: { rotulo: 'Enviada', tom: 'azul' },
  ENTREGUE: { rotulo: 'Entregue', tom: 'verde' },
  LIDA: { rotulo: 'Lida', tom: 'verde' },
  FALHOU: { rotulo: 'Falhou', tom: 'vermelho' },
};

export function WhatsappPage() {
  const estado = useCarregar(() => api.get<EstadoWhatsappWeb>('/whatsapp-web'), []);
  const envios = useCarregar(() => api.get<PainelConfirmacoes>('/confirmacoes/envios'), []);
  const [acao, setAcao] = useState<'conectar' | 'desconectar' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const mensagens = useCarregar(() => api.get<MensagemConfirmacaoResumo[]>('/confirmacoes/mensagens'), []);
  const [tipoTeste, setTipoTeste] = useState('DIAG');
  const [telefone, setTelefone] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tom: 'erro' | 'info'; texto: string } | null>(null);
  const [reenviando, setReenviando] = useState<string | null>(null);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  // O QR muda a cada ~20 s e a fila anda em segundos: a tela acompanha sozinha.
  useEffect(() => {
    const t = setInterval(() => {
      void estado.recarregar(true);
      void envios.recarregar(true);
    }, 2500);
    return () => clearInterval(t);
  }, [estado.recarregar, envios.recarregar]);

  async function executar(qual: 'conectar' | 'desconectar') {
    if (qual === 'desconectar' && !confirm('Desconectar o celular e apagar a sessão? Para voltar a enviar, será preciso ler o QR code de novo.')) return;
    setAcao(qual);
    setErro(null);
    try {
      await api.post(`/whatsapp-web/${qual}`);
      await estado.recarregar(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha.');
    } finally {
      setAcao(null);
    }
  }

  async function enviarTeste(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setAviso(null);
    try {
      await api.post('/confirmacoes/teste', { telefone, tipo: tipoTeste });
      setAviso({ tom: 'info', texto: 'Mensagem de teste na fila. Acompanhe em "Últimos envios".' });
      setTelefone('');
      await envios.recarregar(true);
    } catch (err) {
      setAviso({ tom: 'erro', texto: err instanceof Error ? err.message : 'Falha.' });
    } finally {
      setEnviando(false);
    }
  }

  async function reenviar(id: string) {
    setReenviando(id);
    setErroEnvio(null);
    try {
      await api.post(`/confirmacoes/envios/${id}/reenviar`);
      await envios.recarregar(true);
    } catch (err) {
      setErroEnvio(err instanceof Error ? err.message : 'Falha ao reenviar.');
    } finally {
      setReenviando(null);
    }
  }

  const s = estado.dados;
  const msgTeste = mensagens.dados?.find((m) => m.tipo === tipoTeste);
  const c = s?.conexao;
  const ligado = c && (c.status === 'CONECTADO' || c.status === 'AGUARDANDO_QR' || c.status === 'CAIU');

  return (
    <>
      <TituloPagina titulo="WhatsApp de confirmações" descricao="O celular que manda a confirmação a quem conclui um formulário do site." />
      {estado.erro && <div className="mb-4"><CaixaAviso>{estado.erro}</CaixaAviso></div>}
      {!s ? (
        estado.carregando && <Carregando />
      ) : (
        <div className="grid gap-6">
          {!s.ativoNesteServidor && <CaixaAviso tom="aviso">O WhatsApp está desligado neste servidor (WHATSAPP_WEB_ATIVO). Nada é conectado nem enviado daqui.</CaixaAviso>}
          {!s.producao && s.somentePara?.length === 0 && (
            <CaixaAviso tom="aviso">Modo de teste sem WHATSAPP_WEB_SOMENTE_PARA: nenhuma mensagem será enviada.</CaixaAviso>
          )}
          {!s.producao && !!s.somentePara?.length && (
            <CaixaAviso tom="info">Modo de teste: só estes números recebem — {s.somentePara.join(', ')}.</CaixaAviso>
          )}

          <Cartao className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div className="space-y-3">
                <h2 className="font-bold">Conexão</h2>
                <Selo tom={CONEXAO[c!.status].tom}>{CONEXAO[c!.status].rotulo}</Selo>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
                  <dt className="text-paper-muted">Número</dt>
                  <dd>{c!.telefone ? `+${c!.telefone}` : '—'}{c!.nomePerfil ? ` · ${c!.nomePerfil}` : ''}</dd>
                  <dt className="text-paper-muted">Conectado</dt>
                  <dd>{haQuanto(c!.conectadoEm)}</dd>
                  <dt className="text-paper-muted">Última queda</dt>
                  <dd>{haQuanto(c!.ultimaQuedaEm)}</dd>
                  <dt className="text-paper-muted">Modo</dt>
                  <dd>{s.producao ? 'Produção' : 'Teste'}</dd>
                </dl>
                {c!.ultimoErro && <p className="text-sm text-paper-danger">{c!.ultimoErro}</p>}
                {erro && <CaixaAviso>{erro}</CaixaAviso>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Botao variante="primaria" onClick={() => void executar('conectar')} carregando={acao === 'conectar'} disabled={!s.ativoNesteServidor || c!.status === 'CONECTADO'}>
                    <Smartphone size={16} aria-hidden="true" />
                    Conectar
                  </Botao>
                  {ligado && (
                    <Botao variante="perigo" onClick={() => void executar('desconectar')} carregando={acao === 'desconectar'}>
                      Desconectar e apagar sessão
                    </Botao>
                  )}
                </div>
              </div>
              {c!.qr && (
                <div className="text-center">
                  <img src={c!.qr} alt="QR code para conectar o WhatsApp" className="w-56 h-56 rounded-xl border border-paper-line" />
                  <ol className="mt-3 text-left text-xs text-paper-soft list-decimal pl-4 space-y-0.5 max-w-[240px]">
                    <li>Abra o WhatsApp no celular que vai enviar.</li>
                    <li>
                      <strong>Mais opções</strong> ou <strong>Configurações</strong> → <strong>Aparelhos conectados</strong>.
                    </li>
                    <li>
                      <strong>Conectar um aparelho</strong> e aponte a câmera para o QR.
                    </li>
                  </ol>
                </div>
              )}
            </div>
          </Cartao>

          <div className="grid gap-6 lg:grid-cols-2 items-start">
            <Cartao className="p-6">
              <h2 className="font-bold mb-4">Enviar mensagem de teste</h2>
              <form onSubmit={(e) => void enviarTeste(e)} className="space-y-3">
                <div>
                  <Rotulo htmlFor="tipo-teste">Mensagem do formulário</Rotulo>
                  <select id="tipo-teste" value={tipoTeste} onChange={(e) => setTipoTeste(e.target.value)} className={classeCampo}>
                    {(mensagens.dados ?? []).map((m) => (
                      <option key={m.tipo} value={m.tipo}>{m.formulario}</option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <Rotulo htmlFor="tel-teste">Telefone com DDD</Rotulo>
                    <input id="tel-teste" type="tel" required value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(62) 99999-0000" className={classeCampo} />
                  </div>
                  <Botao type="submit" variante="primaria" carregando={enviando}>
                    <Send size={16} aria-hidden="true" />
                    Enviar
                  </Botao>
                </div>
              </form>
              {aviso && <div className="mt-3"><CaixaAviso tom={aviso.tom}>{aviso.texto}</CaixaAviso></div>}
            </Cartao>
            <Cartao className="p-6">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="font-bold">A mensagem</h2>
                <Link to="/mensagens" className="text-sm font-semibold text-paper-accent hover:underline">Editar mensagens</Link>
              </div>
              {msgTeste ? (
                <BalaoWhatsapp texto={montarMensagem(msgTeste.texto, { formulario: msgTeste.formulario, protocolo: `${msgTeste.tipo}-20261211-A1B2` })} />
              ) : (
                <Carregando />
              )}
              <p className="mt-2 text-xs text-paper-muted">O teste sai sem nome e com protocolo de exemplo.</p>
            </Cartao>
          </div>

          <Cartao>
            <h2 className="font-bold px-6 pt-5 pb-3">Últimos envios</h2>
            <p className="px-6 -mt-2 pb-3 text-xs text-paper-muted">
              Falha técnica tenta de novo sozinha, até 5 vezes. Com o número desconectado, a mensagem espera na fila por até 6 horas.
            </p>
            {erroEnvio && <div className="px-6 pb-3"><CaixaAviso>{erroEnvio}</CaixaAviso></div>}
            {!envios.dados?.envios.length ? (
              <Vazio titulo="Nenhum envio ainda." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-paper-muted border-y border-paper-line">
                      <th className="px-6 py-2.5 font-semibold">Quando</th>
                      <th className="px-6 py-2.5 font-semibold">Origem</th>
                      <th className="px-6 py-2.5 font-semibold">Para</th>
                      <th className="px-6 py-2.5 font-semibold">Situação</th>
                      <th className="px-6 py-2.5"><span className="sr-only">Ações</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {envios.dados.envios.map((e) => (
                      <tr key={e.id} className="border-b border-paper-line last:border-0 align-top">
                        <td className="px-6 py-3 whitespace-nowrap text-paper-soft">{dataHora(e.criadoEm)}</td>
                        <td className="px-6 py-3">
                          {e.origem === 'PAINEL' ? 'Teste' : e.formulario}
                          {e.protocolo && <p className="font-mono text-xs text-paper-muted">{e.protocolo}</p>}
                        </td>
                        <td className="px-6 py-3 font-mono text-xs">{e.destino}</td>
                        <td className="px-6 py-3">
                          <Selo tom={e.proximaTentativaEm ? 'ambar' : ENVIO[e.status].tom}>
                            {e.proximaTentativaEm ? 'Tentando de novo' : ENVIO[e.status].rotulo}
                          </Selo>
                          {e.proximaTentativaEm && (
                            <p className="mt-1 text-xs text-paper-soft">
                              {e.tentativas} de 5 tentativas falharam · próxima às{' '}
                              {new Date(e.proximaTentativaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          )}
                          {e.erroMotivo && (
                            <p className={`mt-1 text-xs max-w-sm ${e.status === 'FALHOU' ? 'text-paper-danger' : 'text-paper-muted'}`}>{e.erroMotivo}</p>
                          )}
                        </td>
                        <td className="px-6 py-3 text-right">
                          {e.status === 'FALHOU' && (
                            <Botao tamanho="sm" carregando={reenviando === e.id} onClick={() => void reenviar(e.id)}>
                              <RotateCcw size={14} aria-hidden="true" />
                              Reenviar
                            </Botao>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Cartao>
        </div>
      )}
    </>
  );
}
