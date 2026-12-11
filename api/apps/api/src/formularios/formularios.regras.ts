import type { ParPerguntaResposta } from '@cosmmus/shared';

/**
 * Freios do endereço público das respostas. Cada preenchimento salva dezenas
 * de vezes (a cada campo), mas só a **primeira** gravação de um protocolo cria
 * linha — é essa que se conta.
 */
export interface LimitesRespostas {
  novasPorIpHora: number;
  novasGeralHora: number;
}

export const LIMITES_RESPOSTAS_PADRAO: LimitesRespostas = { novasPorIpHora: 20, novasGeralHora: 300 };

export function lerLimitesRespostas(env: { get(chave: string): string | undefined }): LimitesRespostas {
  const n = (chave: string, padrao: number) => {
    const v = Number(env.get(chave));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : padrao;
  };
  return {
    novasPorIpHora: n('FORMULARIO_LIMITE_NOVOS_POR_IP_HORA', LIMITES_RESPOSTAS_PADRAO.novasPorIpHora),
    novasGeralHora: n('FORMULARIO_LIMITE_NOVOS_GERAL_HORA', LIMITES_RESPOSTAS_PADRAO.novasGeralHora),
  };
}

/** Respostas por página na lista. */
export const POR_PAGINA = 50;

// ── CSV ──────────────────────────────────────────────────────────────────────

/**
 * Lê um CSV (RFC 4180: aspas, aspas dobradas, quebras de linha dentro de
 * aspas). O separador é descoberto na primeira linha: `,` (o "Baixar › CSV" do
 * Google Planilhas) ou `;` (Excel em português).
 */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const primeira = t.slice(0, t.search(/\r?\n|$/));
  const sep = (primeira.match(/;/g)?.length ?? 0) > (primeira.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linha.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas.filter((l) => l.some((c) => c.trim() !== ''));
}

/**
 * Escreve CSV para abrir no Excel em português: `;` como separador e o BOM do
 * UTF-8 na frente (sem ele, o Excel estraga os acentos). Fórmulas são
 * neutralizadas — quem preencheu o formulário escreveu o texto, e `=HYPERLINK(...)`
 * numa resposta viraria um link clicável na planilha de quem exporta.
 */
export function escreverCsv(linhas: readonly (readonly string[])[]): string {
  const celula = (v: string) => {
    const seguro = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
  };
  return '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n';
}

/**
 * As colunas de perguntas para exportar um formulário: a união das perguntas
 * de todas as respostas, na ordem em que aparecem — começando pela resposta
 * mais nova, que tem a versão atual do formulário.
 */
export function colunasDasRespostas(maisNovasPrimeiro: readonly ParPerguntaResposta[][]): string[] {
  const vistas = new Set<string>();
  const colunas: string[] = [];
  for (const respostas of maisNovasPrimeiro) {
    for (const r of respostas) {
      if (!vistas.has(r.pergunta)) {
        vistas.add(r.pergunta);
        colunas.push(r.pergunta);
      }
    }
  }
  return colunas;
}

// ── Planilha (importação única) ──────────────────────────────────────────────

/**
 * "11/12/2026, 13:36:30" (o `toLocaleString('pt-BR')` do site, em Brasília) →
 * Date. Sem fuso no texto: é sempre o de Brasília (-03:00, sem horário de verão
 * desde 2019). `null` se não reconhecer.
 */
export function dataDaPlanilha(texto: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(texto.trim());
  if (!m) return null;
  const [, d, mes, a, h = '0', min = '0', s = '0'] = m;
  const iso = `${a}-${mes!.padStart(2, '0')}-${d!.padStart(2, '0')}T${h.padStart(2, '0')}:${min}:${s.padStart(2, '0')}-03:00`;
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? null : data;
}
