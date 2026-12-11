import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, MessageCircle, Printer } from 'lucide-react';
import type { RespostaFormularioDetalhe } from '@cosmmus/shared';
import { api } from '../services/api';
import { Botao, CaixaAviso, Cartao, Carregando, Selo, dataHora, useCarregar } from '../components/ui';
import { SeloStatus } from './Formularios';

/** "(62) 99999-0000" → "5562999990000", para o link do WhatsApp. */
function telefoneWhatsapp(telefone: string): string | null {
  const d = telefone.replace(/\D/g, '');
  if (d.length < 10) return null;
  return d.length <= 11 ? `55${d}` : d;
}

/** "2.1 Nome completo [Linha · Coluna]" → número e enunciado separados. */
function separar(pergunta: string): { numero: string | null; texto: string } {
  const m = /^([A-Z]?\d+(?:\.\d+)*|[A-Z]\d*)\s+(.*)$/.exec(pergunta);
  return m ? { numero: m[1]!, texto: m[2]! } : { numero: null, texto: pergunta };
}

export function RespostaPage() {
  const { id = '' } = useParams();
  const { dados: r, erro, carregando } = useCarregar(() => api.get<RespostaFormularioDetalhe>(`/formularios/respostas/${id}`), [id]);
  const [todas, setTodas] = useState(false);

  if (carregando && !r) return <Carregando />;
  if (erro || !r) return <CaixaAviso>{erro ?? 'Resposta não encontrada.'}</CaixaAviso>;

  const respondidas = r.respostas.filter((x) => x.resposta);
  const visiveis = todas ? r.respostas : respondidas;
  const zap = r.telefone ? telefoneWhatsapp(r.telefone) : null;

  return (
    <>
      <Link to="/formularios" className="nao-imprimir inline-flex items-center gap-1.5 text-sm font-semibold text-paper-soft hover:text-paper-accent mb-4">
        <ArrowLeft size={16} aria-hidden="true" />
        Formulários
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <p className="text-sm font-semibold text-paper-accent">{r.formulario}</p>
          <h1 className="text-2xl font-extrabold tracking-tight">{r.nome ?? 'Sem nome'}</h1>
          {r.organizacao && <p className="text-paper-soft">{r.organizacao}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <SeloStatus status={r.status} etapa={r.etapa} />
            <Selo>
              <span className="font-mono">{r.protocolo}</span>
            </Selo>
            {r.origem === 'PLANILHA' && <Selo tom="azul">Importada da planilha</Selo>}
          </div>
        </div>
        <div className="nao-imprimir flex flex-wrap gap-2">
          {r.email && (
            <a href={`mailto:${r.email}`} className="inline-flex items-center gap-2 rounded-lg border border-paper-line bg-white px-4 py-2.5 text-sm font-semibold hover:border-paper-accent hover:text-paper-accent">
              <Mail size={16} aria-hidden="true" />
              E-mail
            </a>
          )}
          {zap && (
            <a
              href={`https://wa.me/${zap}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-paper-line bg-white px-4 py-2.5 text-sm font-semibold hover:border-paper-accent hover:text-paper-accent"
            >
              <MessageCircle size={16} aria-hidden="true" />
              WhatsApp
            </a>
          )}
          <Botao onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Imprimir
          </Botao>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_260px] items-start">
        <Cartao>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-paper-line px-5 py-3.5">
            <h2 className="font-bold">Respostas</h2>
            {r.respostas.length > respondidas.length && (
              <label className="nao-imprimir flex items-center gap-2 text-sm text-paper-soft cursor-pointer">
                <input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} className="accent-paper-accent w-4 h-4" />
                Mostrar as {r.respostas.length - respondidas.length} sem resposta
              </label>
            )}
          </div>
          {visiveis.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-paper-muted">Nenhuma pergunta respondida ainda.</p>
          ) : (
            <dl className="divide-y divide-paper-line">
              {visiveis.map((x, i) => {
                const { numero, texto } = separar(x.pergunta);
                return (
                  <div key={i} className="px-5 py-3.5 grid gap-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6">
                    <dt className="text-sm text-paper-soft">
                      {numero && <span className="font-mono text-xs font-semibold text-paper-accent mr-1.5">{numero}</span>}
                      {texto}
                    </dt>
                    <dd className={x.resposta ? 'text-sm whitespace-pre-wrap break-words' : 'text-sm text-paper-muted italic'}>{x.resposta || 'Sem resposta'}</dd>
                  </div>
                );
              })}
            </dl>
          )}
        </Cartao>

        <Cartao className="p-5">
          <dl className="grid gap-3 text-sm">
            {[
              ['Iniciado em', dataHora(r.iniciadoEm)],
              ['Concluído em', dataHora(r.concluidoEm)],
              ['Última atualização', dataHora(r.atualizadoEm)],
              ['Etapa alcançada', r.etapa ?? '—'],
              ['E-mail', r.email ?? '—'],
              ['Telefone', r.telefone ?? '—'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-semibold text-paper-muted">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </Cartao>
      </div>
    </>
  );
}
