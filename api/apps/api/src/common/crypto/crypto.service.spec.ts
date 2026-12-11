import { describe, expect, it } from 'vitest';
import { CryptoService } from './crypto.service';

const comChave = (raw: string) => {
  const c = new CryptoService({} as never);
  c.usarChave(raw);
  return c;
};

describe('CryptoService', () => {
  it('cifra e decifra; cada cifragem sai diferente', () => {
    const c = comChave('a'.repeat(64));
    const a = c.encrypt('segredo');
    expect(a).not.toBe(c.encrypt('segredo'));
    expect(c.decrypt(a)).toBe('segredo');
  });

  it('outra chave não abre', () => {
    const a = comChave('a'.repeat(64)).encrypt('segredo');
    expect(() => comChave('b'.repeat(64)).decrypt(a)).toThrow();
  });

  it('aceita hex e base64, e recusa tamanho errado', () => {
    expect(() => comChave(Buffer.alloc(32, 7).toString('base64'))).not.toThrow();
    expect(() => comChave('curta')).toThrow(/32 bytes/);
  });

  it('resumo é estável e não revela o texto', () => {
    const c = comChave('a'.repeat(64));
    expect(c.resumo('200.1.2.3')).toBe(c.resumo('200.1.2.3'));
    expect(c.resumo('200.1.2.3')).not.toContain('200');
    expect(c.resumo('200.1.2.3')).not.toBe(comChave('b'.repeat(64)).resumo('200.1.2.3'));
  });
});
