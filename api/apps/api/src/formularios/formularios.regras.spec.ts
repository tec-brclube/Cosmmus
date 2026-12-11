import { describe, expect, it } from 'vitest';
import { SalvarRespostaFormularioSchema, lerLinhaFormulario, statusDaPlanilha } from '@cosmmus/shared';
import { colunasDasRespostas, dataDaPlanilha, escreverCsv, lerCsv, lerLimitesRespostas } from './formularios.regras';
import { respostasDaPlanilha } from './planilha';

const CABECALHOS = ['Data/hora', 'Protocolo', 'Status', 'Última atualização', 'Etapa alcançada', '1 Nome', '2 Cooperativa', '5 WhatsApp', '6 E-mail'];

describe('lerLinhaFormulario', () => {
  it('tira as colunas de controle e monta o resumo pelos ids do formulário', () => {
    const r = lerLinhaFormulario('COOP', CABECALHOS, ['d', 'COOP-20261211-AB12', 'Concluído', 'u', '1 de 1', 'Maria', 'Coop Sol', '(62) 99999-0000', '']);
    expect(r.respostas).toEqual([
      { pergunta: '1 Nome', resposta: 'Maria' },
      { pergunta: '2 Cooperativa', resposta: 'Coop Sol' },
      { pergunta: '5 WhatsApp', resposta: '(62) 99999-0000' },
      { pergunta: '6 E-mail', resposta: '' },
    ]);
    expect(r).toMatchObject({ nome: 'Maria', organizacao: 'Coop Sol', telefone: '(62) 99999-0000', email: null });
  });

  it('"1 " não confunde com "1.1 "', () => {
    const r = lerLinhaFormulario('DIAG', ['1.1 Outra', '1 Nome da pessoa'], ['x', 'Bia']);
    expect(r.nome).toBe('Bia');
  });

  it('status da planilha', () => {
    expect(statusDaPlanilha('Concluído')).toBe('CONCLUIDA');
    expect(statusDaPlanilha('Em preenchimento')).toBe('EM_PREENCHIMENTO');
  });
});

describe('SalvarRespostaFormularioSchema', () => {
  const ok = { protocolo: 'DIAG-20261211-AB12', chave: 'a'.repeat(32), status: 'Em preenchimento', headers: ['a'], row: ['b'] };

  it('o nome do formulário vem do prefixo do protocolo', () => {
    expect(SalvarRespostaFormularioSchema.parse(ok)).toMatchObject({ tipo: 'DIAG', formulario: 'Diagnóstico Cosmmus' });
  });

  it('recusa protocolo desconhecido, chave curta e linha desalinhada', () => {
    expect(SalvarRespostaFormularioSchema.safeParse({ ...ok, protocolo: 'XYZ-20261211-AB12' }).success).toBe(false);
    expect(SalvarRespostaFormularioSchema.safeParse({ ...ok, chave: 'curta' }).success).toBe(false);
    expect(SalvarRespostaFormularioSchema.safeParse({ ...ok, row: [] }).success).toBe(false);
  });
});

describe('CSV', () => {
  it('lê aspas, aspas dobradas, quebra de linha e o BOM; descobre o separador', () => {
    expect(lerCsv('﻿a,b\r\n"x, y","diz ""oi""\nok"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'diz "oi"\nok'],
    ]);
    expect(lerCsv('a;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('escreve para o Excel e neutraliza fórmula', () => {
    expect(escreverCsv([['Nome', 'Obs'], ['=HYPERLINK("x")', 'a;b']])).toBe('﻿Nome;Obs\r\n"\'=HYPERLINK(""x"")";"a;b"\r\n');
  });

  it('volta ao que leu', () => {
    const linhas = [['Protocolo', 'Mensagem'], ['COOP-1', 'linha 1\nlinha "2"; fim']];
    expect(lerCsv(escreverCsv(linhas))).toEqual(linhas);
  });

  it('colunas: as da resposta mais nova primeiro, depois as que só as antigas têm', () => {
    const p = (...ps: string[]) => ps.map((pergunta) => ({ pergunta, resposta: '' }));
    expect(colunasDasRespostas([p('1 Nome', '2 Novo'), p('1 Nome', '3 Antigo')])).toEqual(['1 Nome', '2 Novo', '3 Antigo']);
  });
});

describe('planilha', () => {
  it('data da planilha no fuso de Brasília', () => {
    expect(dataDaPlanilha('11/12/2026, 13:36:30')?.toISOString()).toBe('2026-12-11T16:36:30.000Z');
    expect(dataDaPlanilha('1/2/2026 08:05')?.toISOString()).toBe('2026-02-01T11:05:00.000Z');
    expect(dataDaPlanilha('ontem')).toBeNull();
  });

  it('converte a aba exportada, ignorando linha sem protocolo conhecido', () => {
    const { respostas, ignoradas } = respostasDaPlanilha([
      CABECALHOS,
      ['10/12/2026, 09:00:00', 'COOP-20261210-AB12', 'Concluído', '10/12/2026, 09:05:00', '1 de 1', 'Maria', 'Coop', '62999990000', ''],
      ['10/12/2026, 10:00:00', 'teste', 'Concluído', '', '', 'x', '', '', ''],
    ]);
    expect(ignoradas).toBe(1);
    expect(respostas).toHaveLength(1);
    expect(respostas[0]).toMatchObject({
      protocolo: 'COOP-20261210-AB12',
      tipo: 'COOP',
      formulario: 'Cosmmus Coop',
      status: 'CONCLUIDA',
      nome: 'Maria',
      dataHoraSite: '10/12/2026, 09:00:00',
    });
    expect(respostas[0]!.iniciadoEm.toISOString()).toBe('2026-12-10T12:00:00.000Z');
    expect(respostas[0]!.concluidoEm?.toISOString()).toBe('2026-12-10T12:05:00.000Z');
  });

  it('sem a coluna Protocolo, explica o que fazer', () => {
    expect(() => respostasDaPlanilha([['a', 'b']])).toThrow(/Protocolo/);
  });
});

describe('lerLimitesRespostas', () => {
  it('usa o .env e cai no padrão com valor inválido', () => {
    expect(lerLimitesRespostas({ get: (k) => ({ FORMULARIO_LIMITE_NOVOS_POR_IP_HORA: '7', FORMULARIO_LIMITE_NOVOS_GERAL_HORA: 'x' })[k] })).toEqual({
      novasPorIpHora: 7,
      novasGeralHora: 300,
    });
  });
});
