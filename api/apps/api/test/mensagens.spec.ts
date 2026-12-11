/**
 * As mensagens editáveis contra o Postgres do schema `testes`: salvar,
 * restaurar, e a confirmação de cada formulário saindo com o seu texto.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { MENSAGENS_PADRAO } from '@cosmmus/shared';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { CryptoService } from '../src/common/crypto/crypto.service';
import { ConfirmacoesService } from '../src/confirmacoes/confirmacoes.service';
import { MensagensService } from '../src/confirmacoes/mensagens.service';
import type { WhatsappWebService } from '../src/whatsapp-web/whatsapp-web.service';

const prisma = new PrismaService();
const crypto = new CryptoService({} as never);
crypto.usarChave('d'.repeat(64));
const mensagens = new MensagensService(prisma);
const whatsapp = {
  checarDestino: () => ({ ok: true as const }),
  conectada: () => ({ conexaoId: 'x' }),
} as unknown as WhatsappWebService;
const svc = new ConfirmacoesService(prisma, crypto, whatsapp, mensagens, { get: () => undefined } as never);

const criados: string[] = [];
const ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const telefone = () => `17 9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
async function confirmar(tipo: string, nome = 'Maria') {
  const protocolo = `${tipo}-20991231-${randomBytes(2).toString('hex').toUpperCase()}`;
  criados.push(protocolo);
  await svc.confirmar({ protocolo, telefone: telefone(), nome }, ip());
  return prisma.envioConfirmacao.findUniqueOrThrow({ where: { protocolo } });
}

let autor = '';
beforeEach(async () => {
  await prisma.mensagemConfirmacao.deleteMany();
  await prisma.usuario.deleteMany({ where: { email: 'redatora@cosmmus.com' } });
  autor = (await prisma.usuario.create({ data: { email: 'redatora@cosmmus.com', nome: 'Redatora', status: 'ATIVO' } })).id;
});

afterAll(async () => {
  await prisma.mensagemConfirmacao.deleteMany();
  await prisma.envioConfirmacao.deleteMany({ where: { OR: [{ protocolo: { in: criados } }, { origem: 'PAINEL', destinoTelefone: { startsWith: '5517' } }] } });
  await prisma.usuario.deleteMany({ where: { email: 'redatora@cosmmus.com' } });
  await prisma.$disconnect();
});

describe('mensagens por formulário', () => {
  it('sem edição, cada formulário lista o seu padrão', async () => {
    const lista = await mensagens.listar();
    expect(lista.map((m) => m.tipo)).toEqual(['COSMMUS', 'DIAG', 'COOP']);
    for (const m of lista) {
      expect(m).toMatchObject({ texto: MENSAGENS_PADRAO[m.tipo], personalizada: false, atualizadoPor: null });
    }
  });

  it('salvar muda só aquele formulário e diz quem mudou', async () => {
    const r = await mensagens.salvar('COOP', 'Oi, {nome}! Coop recebeu: {protocolo}', autor);
    expect(r).toMatchObject({ tipo: 'COOP', personalizada: true, atualizadoPor: 'Redatora' });
    const lista = await mensagens.listar();
    expect(lista.find((m) => m.tipo === 'DIAG')!.personalizada).toBe(false);
  });

  it('a confirmação de cada formulário sai com o seu texto — o editado ou o padrão', async () => {
    await mensagens.salvar('COOP', 'Oi, {nome}! Coop recebeu: {protocolo}', autor);

    const coop = await confirmar('COOP');
    expect(coop.texto).toBe(`Oi, Maria! Coop recebeu: ${coop.protocolo}`);

    const diag = await confirmar('DIAG', '');
    expect(diag.texto).toContain('Olá! Aqui é a *Cosmmus Business*.');
    expect(diag.texto).toContain(`Protocolo: *${diag.protocolo}*`);
    expect(diag.texto).toContain('*Diagnóstico Cosmmus*');
  });

  it('editar não muda o que já está na fila', async () => {
    const antes = await confirmar('COSMMUS');
    await mensagens.salvar('COSMMUS', 'Texto novo {protocolo}', autor);
    expect((await prisma.envioConfirmacao.findUniqueOrThrow({ where: { id: antes.id } })).texto).toBe(antes.texto);
  });

  it('restaurar volta ao padrão; salvar igual ao padrão não guarda cópia', async () => {
    await mensagens.salvar('DIAG', 'Outro texto {protocolo}', autor);
    expect((await mensagens.restaurar('DIAG')).texto).toBe(MENSAGENS_PADRAO.DIAG);

    await mensagens.salvar('DIAG', MENSAGENS_PADRAO.DIAG!, autor);
    expect(await prisma.mensagemConfirmacao.count()).toBe(0);
  });

  it('o teste do painel manda a mensagem do formulário escolhido', async () => {
    await mensagens.salvar('COOP', 'Teste Coop {formulario} {protocolo}', autor);
    await svc.enviarTeste(telefone(), 'COOP');
    const e = await prisma.envioConfirmacao.findFirstOrThrow({ where: { origem: 'PAINEL' }, orderBy: { criadoEm: 'desc' } });
    expect(e).toMatchObject({ formulario: 'Cosmmus Coop', texto: 'Teste Coop Cosmmus Coop COOP-20261211-A1B2' });
  });

  it('formulário que não existe é 404', async () => {
    await expect(mensagens.salvar('XPTO', 'Texto {protocolo}', autor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(mensagens.restaurar('XPTO')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('apagar a pessoa que editou não apaga a mensagem', async () => {
    await mensagens.salvar('COOP', 'Fica {protocolo}', autor);
    await prisma.usuario.delete({ where: { id: autor } });
    expect((await mensagens.listar()).find((m) => m.tipo === 'COOP')).toMatchObject({ texto: 'Fica {protocolo}', atualizadoPor: null });
  });
});
