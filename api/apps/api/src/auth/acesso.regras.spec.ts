import { describe, expect, it } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { conferirDominio, duracaoEmSegundos, exigirAtivo, lerAdministradoresIniciais, lerRegrasDominio } from './acesso.regras';
import { perfilDoGoogle } from './google.strategy';

const regras = { dominio: 'cosmmus.com', exigirWorkspace: true };

describe('conferirDominio', () => {
  it('aceita conta @cosmmus.com do Workspace da Cosmmus', () => {
    expect(() => conferirDominio({ email: 'ana@cosmmus.com', dominioGoogle: 'cosmmus.com' }, regras)).not.toThrow();
  });

  it('recusa e-mail de outro domínio, mesmo com Workspace', () => {
    expect(() => conferirDominio({ email: 'ana@gmail.com', dominioGoogle: undefined }, regras)).toThrow(/Só contas @cosmmus.com/);
    expect(() => conferirDominio({ email: 'ana@cosmmus.com.br', dominioGoogle: 'cosmmus.com.br' }, regras)).toThrow(ForbiddenException);
  });

  it('recusa conta Google pessoal criada com o e-mail da empresa (sem hd)', () => {
    expect(() => conferirDominio({ email: 'ana@cosmmus.com', dominioGoogle: undefined }, regras)).toThrow(/não é do Google Workspace/);
  });

  it('com ACESSO_EXIGIR_WORKSPACE=false, basta o e-mail do domínio', () => {
    expect(() => conferirDominio({ email: 'ana@cosmmus.com' }, { ...regras, exigirWorkspace: false })).not.toThrow();
  });

  it('lê o domínio do .env com ou sem @, e o padrão exige Workspace', () => {
    expect(lerRegrasDominio({ get: (k) => ({ ACESSO_DOMINIO: '@Cosmmus.com' })[k] })).toEqual(regras);
    expect(lerRegrasDominio({ get: (k) => ({ ACESSO_EXIGIR_WORKSPACE: 'false' })[k] }).exigirWorkspace).toBe(false);
  });
});

describe('perfilDoGoogle', () => {
  const base = { id: 'g1', displayName: 'Ana', emails: [{ value: 'Ana@Cosmmus.com', verified: true }], photos: [] };

  it('normaliza o e-mail e guarda o domínio do Workspace', () => {
    expect(perfilDoGoogle({ ...base, _json: { email_verified: true, hd: 'cosmmus.com' } } as never)).toMatchObject({
      googleId: 'g1',
      email: 'ana@cosmmus.com',
      dominioGoogle: 'cosmmus.com',
    });
  });

  it('recusa e-mail que o Google não confirma (ausente conta como não)', () => {
    expect(perfilDoGoogle({ ...base, _json: {} } as never)).toEqual({ erro: 'O Google não confirma o e-mail ana@cosmmus.com.' });
  });
});

describe('exigirAtivo', () => {
  it('pendente e desativado não entram, com frases diferentes', () => {
    expect(() => exigirAtivo('PENDENTE')).toThrow(/aguardando a aprovação/);
    expect(() => exigirAtivo('DESATIVADO')).toThrow(/desativado/);
    expect(() => exigirAtivo('ATIVO')).not.toThrow();
  });
});

describe('utilidades', () => {
  it('lerAdministradoresIniciais: minúsculas, sem vazios', () => {
    expect([...lerAdministradoresIniciais(' Ana@cosmmus.com, ,bia@cosmmus.com')]).toEqual(['ana@cosmmus.com', 'bia@cosmmus.com']);
    expect(lerAdministradoresIniciais(undefined).size).toBe(0);
  });

  it('duracaoEmSegundos', () => {
    expect(duracaoEmSegundos('15m')).toBe(900);
    expect(duracaoEmSegundos('7d')).toBe(604_800);
    expect(duracaoEmSegundos('30')).toBe(30);
    expect(() => duracaoEmSegundos('quinze')).toThrow();
  });
});
