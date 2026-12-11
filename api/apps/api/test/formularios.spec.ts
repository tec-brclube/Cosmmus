/** Respostas dos formulários contra o Postgres (schema `testes`). */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenException, HttpException } from '@nestjs/common';
import { SalvarRespostaFormularioSchema } from '@cosmmus/shared';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { CryptoService } from '../src/common/crypto/crypto.service';
import { FormulariosService } from '../src/formularios/formularios.service';
import { lerCsv } from '../src/formularios/formularios.regras';

const prisma = new PrismaService();
const crypto = new CryptoService({} as never);
crypto.usarChave('c'.repeat(64));
const env: Record<string, string> = { FORMULARIO_LIMITE_NOVOS_POR_IP_HORA: '3' };
const svc = new FormulariosService(prisma, crypto, { get: (k: string) => env[k] } as never);

const CHAVE = 'k'.repeat(32);
const HEADERS = ['Data/hora', 'Protocolo', 'Status', 'Última atualização', 'Etapa alcançada', '1 Nome', '2 Cooperativa', '5 WhatsApp', '8 Mensagem'];

function salvamento(protocolo: string, nome: string, status: 'Em preenchimento' | 'Concluído' = 'Em preenchimento', chave = CHAVE) {
  return SalvarRespostaFormularioSchema.parse({
    protocolo,
    chave,
    status,
    dataHora: '11/12/2026, 10:00:00',
    headers: HEADERS,
    row: ['11/12/2026, 10:00:00', protocolo, status, 'agora', '1 de 1', nome, 'Coop Sol', '62 99999-0000', '=1+1'],
  });
}

beforeEach(async () => {
  await prisma.respostaFormulario.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('FormulariosService.salvar', () => {
  it('o primeiro salvamento cria; os seguintes atualizam a mesma linha', async () => {
    await svc.salvar(salvamento('COOP-20261211-AAAA', 'Ma'), '10.0.0.1');
    await svc.salvar(salvamento('COOP-20261211-AAAA', 'Maria'), '10.0.0.1');
    const linhas = await prisma.respostaFormulario.findMany();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      protocolo: 'COOP-20261211-AAAA',
      tipo: 'COOP',
      formulario: 'Cosmmus Coop',
      status: 'EM_PREENCHIMENTO',
      nome: 'Maria',
      organizacao: 'Coop Sol',
      etapa: '1 de 1',
      origem: 'SITE',
    });
    expect(linhas[0]!.chaveHash).not.toContain(CHAVE);
  });

  it('sem a chave do primeiro salvamento, ninguém mexe na resposta', async () => {
    await svc.salvar(salvamento('COOP-20261211-BBBB', 'Maria'), '10.0.0.1');
    await expect(svc.salvar(salvamento('COOP-20261211-BBBB', 'Invasor', 'Concluído', 'x'.repeat(32)), '10.0.0.9')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect((await prisma.respostaFormulario.findFirstOrThrow()).nome).toBe('Maria');
  });

  it('concluída não volta a "em preenchimento"', async () => {
    await svc.salvar(salvamento('COOP-20261211-CCCC', 'Maria', 'Concluído'), '10.0.0.1');
    await svc.salvar(salvamento('COOP-20261211-CCCC', 'Maria', 'Em preenchimento'), '10.0.0.1');
    const r = await prisma.respostaFormulario.findFirstOrThrow();
    expect(r.status).toBe('CONCLUIDA');
    expect(r.concluidoEm).not.toBeNull();
  });

  it('limite de respostas novas por IP; atualizar não conta', async () => {
    for (const p of ['DIAG-20261211-AA01', 'DIAG-20261211-AA02', 'DIAG-20261211-AA03']) await svc.salvar(salvamento(p, 'x'), '10.9.9.9');
    await svc.salvar(salvamento('DIAG-20261211-AA01', 'y'), '10.9.9.9');
    const erro = await svc.salvar(salvamento('DIAG-20261211-AA04', 'z'), '10.9.9.9').catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(HttpException);
    expect((erro as HttpException).getStatus()).toBe(429);
    await expect(svc.salvar(salvamento('DIAG-20261211-AA05', 'z'), '10.9.9.8')).resolves.toEqual({ ok: true });
  });
});

describe('consulta', () => {
  beforeEach(async () => {
    await svc.salvar(salvamento('COOP-20261211-0001', 'Maria Silva', 'Concluído'), '10.0.0.1');
    await svc.salvar(salvamento('DIAG-20261211-0002', 'João'), '10.0.0.2');
  });

  it('lista com filtro e busca', async () => {
    expect((await svc.listar({ pagina: 1 })).total).toBe(2);
    expect((await svc.listar({ pagina: 1, tipo: 'COOP' })).itens.map((i) => i.protocolo)).toEqual(['COOP-20261211-0001']);
    expect((await svc.listar({ pagina: 1, status: 'EM_PREENCHIMENTO' })).itens.map((i) => i.nome)).toEqual(['João']);
    expect((await svc.listar({ pagina: 1, busca: 'silva' })).itens).toHaveLength(1);
  });

  it('detalhe traz as perguntas e respostas na ordem', async () => {
    const id = (await svc.listar({ pagina: 1, tipo: 'COOP' })).itens[0]!.id;
    const d = await svc.detalhe(id);
    expect(d.respostas.map((r) => r.pergunta)).toEqual(['1 Nome', '2 Cooperativa', '5 WhatsApp', '8 Mensagem']);
  });

  it('resumo por formulário', async () => {
    const r = await svc.resumo();
    expect(r.formularios.find((f) => f.tipo === 'COOP')).toMatchObject({ concluidas: 1, emPreenchimento: 0, ultimos7Dias: 1 });
    expect(r.formularios.find((f) => f.tipo === 'COSMMUS')).toMatchObject({ concluidas: 0, emPreenchimento: 0 });
  });

  it('exporta CSV com as perguntas como colunas e fórmula neutralizada', async () => {
    const { nomeArquivo, csv } = await svc.exportarCsv({ tipo: 'COOP' });
    expect(nomeArquivo).toMatch(/^formularios-coop-\d{4}-\d{2}-\d{2}\.csv$/);
    const [cab, linha] = lerCsv(csv);
    expect(cab!.slice(-4)).toEqual(['1 Nome', '2 Cooperativa', '5 WhatsApp', '8 Mensagem']);
    expect(linha!.slice(0, 3)).toEqual(['COOP-20261211-0001', 'Cosmmus Coop', 'Concluído']);
    expect(linha!.at(-1)).toBe("'=1+1");
  });
});
