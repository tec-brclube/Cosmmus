import { describe, expect, it } from 'vitest';
import {
  CODIGO,
  checarDestino,
  decidirAposQueda,
  escolherVersaoWhatsappWeb,
  esperaReconexaoMs,
  jidsCandidatos,
  lerSomentePara,
  mascararTelefone,
  normalizarTelefoneBR,
  statusEnvioDoBaileys,
  telefoneDoJid,
} from './whatsapp-web.regras';

describe('decidirAposQueda', () => {
  it('o 515 logo depois de ler o QR reabre na hora — não é queda', () => {
    expect(decidirAposQueda(CODIGO.reiniciar, true)).toEqual({ acao: 'reabrir-ja' });
    expect(decidirAposQueda(CODIGO.reiniciar, false)).toEqual({ acao: 'reabrir-ja' });
  });

  it('QR que ninguém leu encerra — o servidor não fica gerando QR sozinho', () => {
    for (const codigo of [CODIGO.perdida, CODIGO.fechada, undefined]) {
      expect(decidirAposQueda(codigo, true)).toMatchObject({ acao: 'encerrar-sessao', motivo: 'O QR code não foi lido a tempo.' });
    }
  });

  it('405 antes do QR diz que a versão foi recusada, não que ninguém leu', () => {
    expect(decidirAposQueda(CODIGO.versaoRecusada, true, false)).toMatchObject({
      acao: 'encerrar-sessao',
      motivo: expect.stringMatching(/405.*versão/),
    });
  });

  it('fechamento antes de qualquer QR mostra o código', () => {
    expect(decidirAposQueda(CODIGO.fechada, true, false)).toEqual({
      acao: 'encerrar-sessao',
      motivo: 'O WhatsApp encerrou a conexão antes de gerar o QR code (código 428).',
    });
  });

  it('erro de fluxo com 500 não apaga a sessão', () => {
    expect(decidirAposQueda(CODIGO.sessaoRuim, false, true, 'Stream Errored (ack)')).toMatchObject({ acao: 'reconectar' });
    expect(decidirAposQueda(CODIGO.sessaoRuim, false, true, 'Connection Failure')).toMatchObject({ acao: 'encerrar-sessao' });
  });

  it('desconectado pelo celular encerra; 403 e 440 param; o resto reconecta', () => {
    expect(decidirAposQueda(CODIGO.deslogado, false)).toMatchObject({ acao: 'encerrar-sessao' });
    expect(decidirAposQueda(CODIGO.proibido, false)).toMatchObject({ acao: 'parar' });
    expect(decidirAposQueda(CODIGO.substituida, false)).toMatchObject({ acao: 'parar' });
    expect(decidirAposQueda(CODIGO.fechada, false)).toMatchObject({ acao: 'reconectar' });
    expect(decidirAposQueda(CODIGO.versaoRecusada, false)).toMatchObject({ acao: 'reconectar' });
  });
});

describe('esperaReconexaoMs', () => {
  it('cresce em dobro até 5 minutos', () => {
    expect([1, 2, 3, 4].map(esperaReconexaoMs)).toEqual([5_000, 10_000, 20_000, 40_000]);
    expect(esperaReconexaoMs(20)).toBe(300_000);
  });
});

describe('escolherVersaoWhatsappWeb', () => {
  const web = { version: [2, 3000, 1056633114] as [number, number, number], isLatest: true };
  const baileys = { version: [2, 3000, 1043857760] as [number, number, number], isLatest: true };
  it('a do web.whatsapp.com vem primeiro; a do Baileys é a reserva', () => {
    expect(escolherVersaoWhatsappWeb(web, baileys)).toEqual([2, 3000, 1056633114]);
    expect(escolherVersaoWhatsappWeb({ ...web, isLatest: false }, baileys)).toEqual([2, 3000, 1043857760]);
    expect(escolherVersaoWhatsappWeb({ ...web, isLatest: false }, null)).toBeUndefined();
  });
});

describe('telefone', () => {
  it('normaliza o que as pessoas digitam no site', () => {
    expect(normalizarTelefoneBR('(62) 99999-0000')).toBe('5562999990000');
    expect(normalizarTelefoneBR('+55 62 99999 0000')).toBe('5562999990000');
    expect(normalizarTelefoneBR('062 99999-0000')).toBe('5562999990000');
    expect(normalizarTelefoneBR('(11) 3333-4444')).toBe('551133334444');
    expect(normalizarTelefoneBR('99999-0000')).toBeNull();
    expect(normalizarTelefoneBR('(62) 89999-0000')).toBeNull();
    expect(normalizarTelefoneBR('abc')).toBeNull();
  });

  it('pergunta ao WhatsApp com e sem o nono dígito; fixo não tem variante', () => {
    expect(jidsCandidatos('5562999990000')).toEqual(['5562999990000@s.whatsapp.net', '556299990000@s.whatsapp.net']);
    expect(jidsCandidatos('556299990000')).toEqual(['556299990000@s.whatsapp.net', '5562999990000@s.whatsapp.net']);
    expect(jidsCandidatos('551133334444')).toEqual(['551133334444@s.whatsapp.net']);
  });

  it('mascara para log e painel', () => {
    expect(mascararTelefone('5562999990000')).toBe('5562*****0000');
  });

  it('lê o número do aparelho conectado', () => {
    expect(telefoneDoJid('5562999990000:12@s.whatsapp.net')).toBe('5562999990000');
    expect(telefoneDoJid(undefined)).toBeNull();
  });
});

describe('lerSomentePara', () => {
  it('normaliza a lista do .env e descarta o que não é telefone', () => {
    expect(lerSomentePara(' (62) 99999-0000 , 11 98888-7777,abc, 123 ')).toEqual(['5562999990000', '5511988887777']);
  });

  it('vazio ou ausente = sem lista', () => {
    expect(lerSomentePara(undefined)).toBeNull();
    expect(lerSomentePara('')).toBeNull();
    expect(lerSomentePara('   ')).toBeNull();
  });

  it('🔒 lista só com lixo não vira "sem trava": nada sai, nem em produção', () => {
    const lista = lerSomentePara('abc, 123');
    expect(lista).toEqual([]);
    expect(checarDestino('5562999990000', lista, true).ok).toBe(false);
  });
});

describe('checarDestino — a trava de testes', () => {
  it('fora de produção, sem lista, nada sai', () => {
    expect(checarDestino('5562999990000', null, false).ok).toBe(false);
    expect(checarDestino('5562999990000', null, true).ok).toBe(true);
  });

  it('com lista, só ela — também em produção — tolerando o nono dígito', () => {
    const lista = lerSomentePara('62 99999-0000, 11988887777');
    expect(checarDestino('5562999990000', lista, false).ok).toBe(true);
    expect(checarDestino('556299990000', lista, false).ok).toBe(true);
    expect(checarDestino('5521977776666', lista, true)).toMatchObject({ ok: false, motivo: expect.stringContaining('5521*****6666') });
  });
});

describe('statusEnvioDoBaileys', () => {
  it('traduz entregue, lida e erro', () => {
    expect([0, 1, 2, 3, 4, 5, null].map(statusEnvioDoBaileys)).toEqual(['FALHOU', null, null, 'ENTREGUE', 'LIDA', 'LIDA', null]);
  });
});
