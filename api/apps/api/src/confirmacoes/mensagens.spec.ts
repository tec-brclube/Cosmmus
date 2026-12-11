import { describe, expect, it } from 'vitest';
import {
  MENSAGENS_PADRAO,
  SalvarMensagemSchema,
  TIPOS_FORMULARIO,
  montarMensagem,
  primeiroNome,
  variaveisDesconhecidas,
} from '@cosmmus/shared';

const dados = { formulario: 'Diagnóstico Cosmmus', protocolo: 'DIAG-20261211-A1B2' };

describe('primeiroNome', () => {
  it('pega o primeiro nome e arruma as maiúsculas', () => {
    expect(primeiroNome('maria DA silva')).toBe('Maria');
    expect(primeiroNome('JOSÉ')).toBe('José');
  });

  it('o que não parece nome é descartado — não vira texto livre na mensagem', () => {
    expect(primeiroNome('https://golpe.com')).toBe('');
    expect(primeiroNome('*Promoção*')).toBe('');
    expect(primeiroNome('')).toBe('');
  });
});

describe('montarMensagem', () => {
  it('troca as variáveis', () => {
    const t = montarMensagem('Olá, {nome}! {formulario} · {protocolo} · {nome}', { ...dados, nome: 'ana paula' });
    expect(t).toBe('Olá, Ana! Diagnóstico Cosmmus · DIAG-20261211-A1B2 · Ana');
  });

  it('sem nome, {nome} some junto com a vírgula ou o espaço antes', () => {
    expect(montarMensagem('Olá, {nome}! Tudo bem?', dados)).toBe('Olá! Tudo bem?');
    expect(montarMensagem('Oi {nome}, recebemos.', dados)).toBe('Oi, recebemos.');
    expect(montarMensagem('{nome}, recebemos.', dados)).toBe('recebemos.');
  });

  it('🔒 nome com cara de link ou formatação não entra; protocolo e formulário perdem * _ ~', () => {
    const t = montarMensagem('Olá, {nome}! {protocolo}', { formulario: 'X', protocolo: '*P*', nome: 'https://golpe.com' });
    expect(t).toBe('Olá! P');
  });

  it('todo formulário tem padrão, com protocolo e marca de teste', () => {
    for (const tipo of TIPOS_FORMULARIO) {
      const t = MENSAGENS_PADRAO[tipo]!;
      expect(t).toContain('{protocolo}');
      expect(t).toMatch(/^🧪 \*MENSAGEM DE TESTE\*/);
      expect(variaveisDesconhecidas(t)).toEqual([]);
    }
    // Uma mensagem para cada formulário, não a mesma repetida.
    expect(new Set(TIPOS_FORMULARIO.map((t) => MENSAGENS_PADRAO[t])).size).toBe(TIPOS_FORMULARIO.length);
  });
});

describe('SalvarMensagemSchema', () => {
  it('recusa variável desconhecida (erro de digitação), dizendo quais valem', () => {
    const r = SalvarMensagemSchema.safeParse({ texto: 'Olá, {nomee}! Protocolo {protocolo}' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/\{nomee\}.*\{nome\}, \{protocolo\}, \{formulario\}/);
  });

  it('recusa vazio e texto longo demais; aceita o normal, sem espaços nas pontas', () => {
    expect(SalvarMensagemSchema.safeParse({ texto: '   ' }).success).toBe(false);
    expect(SalvarMensagemSchema.safeParse({ texto: 'a'.repeat(1501) }).success).toBe(false);
    expect(SalvarMensagemSchema.parse({ texto: '  Olá, {nome}! Recebemos.  ' }).texto).toBe('Olá, {nome}! Recebemos.');
  });
});
