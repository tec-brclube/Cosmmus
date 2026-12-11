import { describe, expect, it } from 'vitest';
import { ConfirmacaoFormularioSchema, formularioDoProtocolo } from '@cosmmus/shared';
import {
  classificarFalha,
  esperaNovaTentativaMs,
  LIMITES_PADRAO,
  lerLimites,
  limiteEstourado,
  statusAvanca,
} from './confirmacoes.regras';

describe('formularioDoProtocolo', () => {
  it('só aceita protocolo de formulário conhecido', () => {
    expect(formularioDoProtocolo('DIAG-20261211-A1B2')).toBe('Diagnóstico Cosmmus');
    expect(formularioDoProtocolo('COOP-20261211-ZZ99')).toBe('Cosmmus Coop');
    expect(formularioDoProtocolo('COSMMUS-20261211-0000')).toBe('Caracterização Organizacional');
    expect(formularioDoProtocolo('XPTO-20261211-A1B2')).toBeNull();
    expect(formularioDoProtocolo('DIAG-2026-A1B2')).toBeNull();
  });
});

describe('ConfirmacaoFormularioSchema', () => {
  it('recusa protocolo desconhecido com mensagem em português', () => {
    const r = ConfirmacaoFormularioSchema.safeParse({ protocolo: 'XX-1', telefone: '62999990000' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe('Protocolo de formulário desconhecido.');
  });

  it('nome é opcional', () => {
    expect(ConfirmacaoFormularioSchema.parse({ protocolo: 'DIAG-20261211-A1B2', telefone: '62999990000' }).nome).toBe('');
  });
});

describe('limites', () => {
  it('lê do ambiente e cai no padrão quando inválido', () => {
    expect(lerLimites(() => undefined)).toEqual(LIMITES_PADRAO);
    expect(lerLimites((n) => (n === 'CONFIRMACAO_LIMITE_POR_IP_HORA' ? '10' : 'abc')).porIpHora).toBe(10);
  });

  it('recusa quando IP, total ou telefone estoura', () => {
    const l = { porIpHora: 5, porTelefoneDia: 3, geralHora: 60 };
    expect(limiteEstourado({ ipUltimaHora: 4, telefoneUltimoDia: 2, geralUltimaHora: 59 }, l)).toBeNull();
    expect(limiteEstourado({ ipUltimaHora: 5, telefoneUltimoDia: 0, geralUltimaHora: 0 }, l)).toMatch(/Muitas/);
    expect(limiteEstourado({ ipUltimaHora: 0, telefoneUltimoDia: 0, geralUltimaHora: 60 }, l)).toMatch(/Muitas/);
    expect(limiteEstourado({ ipUltimaHora: 0, telefoneUltimoDia: 3, geralUltimaHora: 0 }, l)).toMatch(/número/);
  });
});

describe('statusAvanca', () => {
  it('entregue e lida só avançam; falha só antes da entrega', () => {
    expect(statusAvanca('ENVIADA', 'ENTREGUE')).toBe(true);
    expect(statusAvanca('LIDA', 'ENTREGUE')).toBe(false);
    expect(statusAvanca('ENTREGUE', 'LIDA')).toBe(true);
    expect(statusAvanca('ENVIADA', 'FALHOU')).toBe(true);
    expect(statusAvanca('ENTREGUE', 'FALHOU')).toBe(false);
  });
});

describe('novas tentativas', () => {
  it('espera cresce a cada falha e para em 30 min', () => {
    expect([1, 2, 3, 4, 5, 9].map(esperaNovaTentativaMs)).toEqual([30_000, 120_000, 600_000, 1_800_000, 1_800_000, 1_800_000]);
  });

  it('recusa (400) é definitiva; número caído (409) espera; o resto tenta de novo', () => {
    expect(classificarFalha(400)).toBe('definitiva');
    expect(classificarFalha(409)).toBe('esperar');
    expect(classificarFalha(500)).toBe('tentar-de-novo');
    expect(classificarFalha(undefined)).toBe('tentar-de-novo');
  });
});
