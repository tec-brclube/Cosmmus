import { describe, expect, it } from 'vitest';
import { CryptoService } from '../common/crypto/crypto.service';
import { sessaoNoBanco, type ArmazemChaves } from './whatsapp-web-sessao';

function armazemEmMemoria(): ArmazemChaves & { dados: Map<string, string> } {
  const dados = new Map<string, string>();
  return {
    dados,
    ler: async (c) => dados.get(c) ?? null,
    gravar: async (c, v) => void dados.set(c, v),
    apagar: async (c) => void dados.delete(c),
  };
}

function cifra(): CryptoService {
  const c = new CryptoService({} as never);
  c.usarChave('a'.repeat(64));
  return c;
}

/** Uma "cifra" que deixa marca, para provar que nada chega ao armazém em claro (como no ERP). */
const cifraMarcada = {
  encrypt: (t: string) => `cifrado:${Buffer.from(t).toString('base64')}`,
  decrypt: (t: string) => Buffer.from(t.replace(/^cifrado:/, ''), 'base64').toString(),
};

describe('sessaoNoBanco', () => {
  it('sem nada gravado, nasce uma sessão nova (sem "me": vai pedir QR)', async () => {
    const { state } = await sessaoNoBanco(armazemEmMemoria(), cifraMarcada);
    expect(state.creds.me).toBeUndefined();
    expect(Buffer.isBuffer(state.creds.noiseKey.private)).toBe(true);
  });

  it('🚨 nada chega ao armazém em claro: nem as credenciais, nem as chaves do Signal', async () => {
    const armazem = armazemEmMemoria();
    const s = await sessaoNoBanco(armazem, cifraMarcada);
    s.state.creds.me = { id: '5562988881234:3@s.whatsapp.net', name: 'Cosmmus' };
    await s.salvarCreds();
    await s.state.keys.set({ session: { 'a@s.whatsapp.net': new Uint8Array([1, 2, 3]) } });

    expect(armazem.dados.size).toBe(2);
    for (const valor of armazem.dados.values()) {
      expect(valor.startsWith('cifrado:')).toBe(true);
      expect(valor).not.toContain('5562988881234');
    }
    // E o "me" volta ao reabrir: com ele, a conexão não pede QR de novo.
    expect((await sessaoNoBanco(armazem, cifraMarcada)).state.creds.me?.id).toBe('5562988881234:3@s.whatsapp.net');
  });

  it('app-state-sync-key volta como objeto do protobuf, não JSON solto', async () => {
    const { state } = await sessaoNoBanco(armazemEmMemoria(), cifraMarcada);
    await state.keys.set({ 'app-state-sync-key': { k1: { keyData: new Uint8Array([5, 5]), timestamp: 1 } as never } });

    const lidas = await state.keys.get('app-state-sync-key', ['k1']);

    expect(lidas.k1?.constructor?.name).toBe('AppStateSyncKeyData');
  });

  it('sessão nova nasce com credenciais e grava cifrada', async () => {
    const armazem = armazemEmMemoria();
    const { state, salvarCreds } = await sessaoNoBanco(armazem, cifra());
    expect(state.creds.noiseKey).toBeDefined();
    await salvarCreds();
    const gravado = armazem.dados.get('creds')!;
    expect(gravado.startsWith('v1:')).toBe(true);
    // Nada do JSON da sessão aparece em claro.
    expect(gravado).not.toContain('noiseKey');
  });

  it('volta igual depois de reabrir — Buffer incluído', async () => {
    const armazem = armazemEmMemoria();
    const c = cifra();
    const primeira = await sessaoNoBanco(armazem, c);
    await primeira.salvarCreds();
    const segunda = await sessaoNoBanco(armazem, c);
    expect(Buffer.from(segunda.state.creds.noiseKey.private)).toEqual(Buffer.from(primeira.state.creds.noiseKey.private));
  });

  it('chaves do Signal: grava, lê e apaga (valor nulo)', async () => {
    const armazem = armazemEmMemoria();
    const { state } = await sessaoNoBanco(armazem, cifra());
    await state.keys.set({ 'pre-key': { '1': { public: Buffer.from([1, 2]), private: Buffer.from([3, 4]) } } });
    expect(armazem.dados.has('pre-key-1')).toBe(true);
    const lido = await state.keys.get('pre-key', ['1', '2']);
    expect(Buffer.from(lido['1']!.public)).toEqual(Buffer.from([1, 2]));
    expect(lido['2']).toBeUndefined();
    await state.keys.set({ 'pre-key': { '1': null } });
    expect(armazem.dados.has('pre-key-1')).toBe(false);
  });
});
