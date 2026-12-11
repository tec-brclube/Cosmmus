import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { CriarConviteSchema, SalvarRespostaFormularioSchema } from '@cosmmus/shared';
import { ZodErrorFilter } from './zod-error.filter';
import { ZodPipe } from './zod-validation.pipe';

/**
 * Dado inválido é recusa do cliente: `Schema.parse` dentro de um service tem de
 * responder o mesmo 400 do `ZodPipe`, não 500. Mesmo teste do ERP.
 */
describe('ZodErrorFilter', () => {
  it('ZodError lançado no service vira 400 com o motivo em issues', () => {
    const reply = vi.fn();
    const filtro = new ZodErrorFilter();
    Object.assign(filtro, {
      httpAdapterHost: { httpAdapter: { reply, isHeadersSent: () => false } } as unknown as HttpAdapterHost,
    });
    const host = {
      getArgByIndex: (i: number) => (i === 1 ? {} : undefined),
      getArgs: () => [{}, {}],
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ method: 'POST', originalUrl: '/usuarios/convites' }), getResponse: () => ({}) }),
    } as unknown as ArgumentsHost;

    let erro: unknown;
    try {
      CriarConviteSchema.parse({ email: 'nao-e-email', funcoesSlug: ['formularios'] });
    } catch (e) {
      erro = e;
    }
    filtro.catch(erro as never, host);

    expect(reply).toHaveBeenCalledWith(
      {},
      { message: 'Validação falhou', issues: [{ path: 'email', message: 'E-mail inválido.', code: 'invalid_string' }] },
      400,
    );
  });
});

describe('ZodPipe', () => {
  it('devolve o dado já transformado pelo schema', () => {
    const pipe = new ZodPipe(CriarConviteSchema);
    expect(pipe.transform({ email: '  Ana@Cosmmus.com ', funcoesSlug: ['formularios'] })).toEqual({
      email: 'ana@cosmmus.com',
      funcoesSlug: ['formularios'],
    });
  });

  it('recusa com 400, a mensagem do schema em português e o caminho de cada campo', () => {
    const pipe = new ZodPipe(SalvarRespostaFormularioSchema);
    let erro: unknown;
    try {
      pipe.transform({ protocolo: 'XYZ-1', chave: 'curta', status: 'Concluído', headers: ['a'], row: [] });
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(BadRequestException);
    const corpo = (erro as BadRequestException).getResponse() as { message: string; issues: { path: string; message: string }[] };
    expect(corpo.message).toBe('Validação falhou');
    expect(corpo.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'protocolo', message: 'Protocolo de formulário desconhecido.' }),
        expect.objectContaining({ path: 'chave', message: 'Chave inválida.' }),
      ]),
    );
  });
});
