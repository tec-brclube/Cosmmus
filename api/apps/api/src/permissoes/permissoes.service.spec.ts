import { describe, expect, it } from 'vitest';
import { PERMISSOES } from '@cosmmus/shared';
import { resolverAcesso, slugDe } from './permissoes.service';

const f = (slug: string, permissoes: string[], ativo = true) => ({ slug, permissoes, ativo });

describe('resolverAcesso', () => {
  it('soma as funções ativas, ganha as concedidas e perde as retiradas', () => {
    const a = resolverAcesso(
      'ATIVO',
      [f('formularios', ['formularios.ver', 'formularios.exportar']), f('velha', ['config.whatsapp'], false)],
      [
        { permissao: 'formularios.exportar', tipo: 'RETIRADA' },
        { permissao: 'config.usuarios.gerir', tipo: 'CONCEDIDA' },
      ],
    );
    expect(a).toMatchObject({ ativo: true, tudo: false });
    expect([...a.permissoes].sort()).toEqual(['config.usuarios.gerir', 'formularios.ver']);
  });

  it('Administrador tem tudo; inativa não dá nada', () => {
    expect(resolverAcesso('ATIVO', [f('administrador', [])], [{ permissao: 'formularios.ver', tipo: 'RETIRADA' }])).toMatchObject({ tudo: true });
    expect(resolverAcesso('ATIVO', [f('administrador', [], false)], []).tudo).toBe(false);
    expect(resolverAcesso('ATIVO', [f('administrador', [])], []).permissoes.size).toBe(PERMISSOES.length);
  });

  it('quem não está ATIVO não pode nada, nem o Administrador', () => {
    for (const status of ['PENDENTE', 'DESATIVADO', '']) {
      const a = resolverAcesso(status, [f('administrador', [])], [{ permissao: 'formularios.ver', tipo: 'CONCEDIDA' }]);
      expect(a).toMatchObject({ ativo: false, tudo: false });
      expect(a.permissoes.size).toBe(0);
    }
  });

  it('ignora chave que não está no catálogo', () => {
    expect(resolverAcesso('ATIVO', [f('x', ['financeiro.boleto.gerar'])], []).permissoes.size).toBe(0);
  });
});

describe('slugDe', () => {
  it('sem acento, minúsculo, com hífen', () => {
    expect(slugDe('Análise de Propostas!')).toBe('analise-de-propostas');
    expect(slugDe('***')).toBe('funcao');
  });
});
