/**
 * Confirmações contra o Postgres do dev, com o número do WhatsApp trocado por
 * um dublê (nada sai de verdade). Cada teste usa protocolos e telefones
 * próprios e o `afterAll` apaga o que foi criado.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { CryptoService } from '../src/common/crypto/crypto.service';
import { ConfirmacoesService } from '../src/confirmacoes/confirmacoes.service';
import { FilaConfirmacaoService } from '../src/confirmacoes/fila-confirmacao.service';
import { MensagensService } from '../src/confirmacoes/mensagens.service';
import type { WhatsappWebService } from '../src/whatsapp-web/whatsapp-web.service';

const prisma = new PrismaService();
const crypto = new CryptoService({} as never);
crypto.usarChave('c'.repeat(64));

/** Prefixo de telefone deste arquivo: (19) 9xxxx-xxxx, longe dos números reais de teste. */
const telefone = () => `19 9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const protocolo = () => `DIAG-20991231-${randomBytes(2).toString('hex').toUpperCase()}`;
const criados: string[] = [];

let conexaoId = '';
const enviarTexto = vi.fn();
const conectado = { value: true };
const whatsapp = {
  ativoNesteServidor: true,
  // A trava do dublê: bloqueia só o DDD 18.
  checarDestino: (d: string) =>
    d.startsWith('5518') ? { ok: false as const, motivo: 'bloqueado pela trava' } : { ok: true as const },
  conectada: () => (conectado.value ? { conexaoId } : null),
  enviarTexto,
  registrarOuvinte: () => undefined,
} as unknown as WhatsappWebService;

const config = { get: () => undefined } as never;
const svc = new ConfirmacoesService(prisma, crypto, whatsapp, new MensagensService(prisma), config);
const fila = new FilaConfirmacaoService(prisma, whatsapp);

async function confirmar(p: string, tel: string, ip = '10.0.0.1') {
  criados.push(p);
  return svc.confirmar({ protocolo: p, telefone: tel, nome: 'Maria' }, ip);
}

/** Esvazia a fila até o envio deste protocolo sair (pode haver pendentes de outros testes na frente). */
async function processarAte(p: string) {
  for (let i = 0; i < 20; i++) {
    const e = await prisma.envioConfirmacao.findUnique({ where: { protocolo: p } });
    if (e?.status !== 'PENDENTE') return e;
    await fila.enviarProxima();
  }
  throw new Error('a fila não processou o envio');
}

beforeAll(async () => {
  conexaoId = (await prisma.conexaoWhatsappWeb.create({ data: { rotulo: 'teste-vitest' } })).id;
});

afterAll(async () => {
  await prisma.envioConfirmacao.deleteMany({ where: { OR: [{ protocolo: { in: criados } }, { conexaoId }] } });
  await prisma.conexaoWhatsappWeb.deleteMany({ where: { id: conexaoId } });
  await prisma.$disconnect();
});

describe('ConfirmacoesService.confirmar', () => {
  it('enfileira a mensagem de teste e um protocolo só gera uma confirmação', async () => {
    const p = protocolo();
    expect(await confirmar(p, telefone())).toEqual({ repetido: false });
    expect(await confirmar(p, telefone())).toEqual({ repetido: true });
    const e = await prisma.envioConfirmacao.findUniqueOrThrow({ where: { protocolo: p } });
    expect(e).toMatchObject({ status: 'PENDENTE', origem: 'FORMULARIO', formulario: 'Diagnóstico Cosmmus' });
    expect(e.texto).toContain('MENSAGEM DE TESTE');
    expect(e.texto).toContain('Olá, Maria!');
    expect(e.ipHash).not.toContain('10.0.0.1');
  });

  it('a trava de testes deixa o envio na trilha como FALHOU, com o motivo', async () => {
    const p = protocolo();
    await confirmar(p, '18 99999-0000');
    expect(await prisma.envioConfirmacao.findUnique({ where: { protocolo: p } })).toMatchObject({
      status: 'FALHOU',
      erroMotivo: 'bloqueado pela trava',
    });
  });

  it('telefone inválido é recusado', async () => {
    await expect(confirmar(protocolo(), '1234-5678')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('limite por telefone: a quarta no mesmo dia é recusada com 429', async () => {
    const tel = telefone();
    for (let i = 0; i < 3; i++) await confirmar(protocolo(), tel, `10.1.0.${i}`);
    const erro = await confirmar(protocolo(), tel, '10.1.0.9').catch((e) => e);
    expect(erro).toBeInstanceOf(HttpException);
    expect((erro as HttpException).getStatus()).toBe(429);
  });

  it('limite por IP: a sexta na mesma hora é recusada', async () => {
    const ip = `10.2.${Math.floor(Math.random() * 250)}.1`;
    for (let i = 0; i < 5; i++) await confirmar(protocolo(), telefone(), ip);
    await expect(confirmar(protocolo(), telefone(), ip)).rejects.toBeInstanceOf(HttpException);
  });
});

describe('FilaConfirmacaoService', () => {
  it('manda a pendente, guarda o id e acompanha entregue → lida', async () => {
    const p = protocolo();
    await confirmar(p, telefone());
    // Um id por mensagem, como o WhatsApp: pendentes de outros testes podem sair antes.
    enviarTexto.mockImplementation(async () => ({ idExterno: `wa-${randomBytes(8).toString('hex')}`, conexaoId }));
    const e = await processarAte(p);
    expect(e).toMatchObject({ status: 'ENVIADA', idExterno: expect.stringMatching(/^wa-/), conexaoId });
    expect(e!.enviadoEm).not.toBeNull();

    await fila.aoAtualizarStatus({ idExterno: e!.idExterno!, status: 'LIDA' });
    await fila.aoAtualizarStatus({ idExterno: e!.idExterno!, status: 'ENTREGUE' });
    const lida = await prisma.envioConfirmacao.findUniqueOrThrow({ where: { protocolo: p } });
    expect(lida.status).toBe('LIDA');
    expect(lida.entregueEm).not.toBeNull();
  });

  it('recusa do WhatsApp vira FALHOU com o motivo; o mesmo protocolo pode tentar de novo', async () => {
    const p = protocolo();
    await confirmar(p, telefone());
    enviarTexto.mockRejectedValue(new BadRequestException('5519*****0000 não tem WhatsApp.'));
    expect(await processarAte(p)).toMatchObject({ status: 'FALHOU', erroMotivo: '5519*****0000 não tem WhatsApp.' });
    expect(await confirmar(p, telefone())).toEqual({ repetido: false });
  });

  it('número desconectado: a fila espera', async () => {
    const p = protocolo();
    await confirmar(p, telefone());
    conectado.value = false;
    try {
      expect(await fila.enviarProxima()).toBe(false);
      expect((await prisma.envioConfirmacao.findUniqueOrThrow({ where: { protocolo: p } })).status).toBe('PENDENTE');
    } finally {
      conectado.value = true;
    }
  });
});

describe('fila: falhas e novas tentativas', () => {
  /** Um IP por chamada: o limite de 5 por IP não é o assunto aqui. */
  const ipNovo = () => `10.9.${randomBytes(1)[0]}.${randomBytes(1)[0]}`;
  const ok = async () => ({ idExterno: `wa-${randomBytes(8).toString('hex')}`, conexaoId });
  const ler = (p: string) => prisma.envioConfirmacao.findUniqueOrThrow({ where: { protocolo: p } });
  /** Libera a próxima tentativa agora, como se a espera tivesse passado. */
  const passarEspera = (p: string) =>
    prisma.envioConfirmacao.update({ where: { protocolo: p }, data: { proximaTentativaEm: new Date(Date.now() - 1000) } });

  /** Manda tudo o que está pendente de outros testes, para o deste ser o único na fila. */
  async function esvaziarFila() {
    enviarTexto.mockImplementation(ok);
    while (await fila.enviarProxima());
  }

  it('falha técnica volta à fila, espera e sai na tentativa seguinte', async () => {
    await esvaziarFila();
    const p = protocolo();
    await confirmar(p, telefone(), ipNovo());
    enviarTexto.mockRejectedValueOnce(new Error('Connection Closed'));

    await fila.enviarProxima();
    const depois = await ler(p);
    expect(depois).toMatchObject({ status: 'PENDENTE', tentativas: 1, erroMotivo: 'Falha no envio (Connection Closed).' });
    expect(depois.proximaTentativaEm!.getTime() - Date.now()).toBeGreaterThan(20_000);

    // Antes da hora, a fila não a pega.
    enviarTexto.mockImplementation(ok);
    expect(await fila.enviarProxima()).toBe(false);
    expect((await ler(p)).status).toBe('PENDENTE');

    await passarEspera(p);
    expect(await processarAte(p)).toMatchObject({ status: 'ENVIADA', tentativas: 1, erroMotivo: null, proximaTentativaEm: null });
  });

  it(`desiste depois de 5 falhas técnicas, com o motivo`, async () => {
    await esvaziarFila();
    const p = protocolo();
    await confirmar(p, telefone(), ipNovo());
    enviarTexto.mockRejectedValue(new Error('timeout'));

    for (let i = 1; i <= 5; i++) {
      await fila.enviarProxima();
      const e = await ler(p);
      expect(e.tentativas).toBe(i);
      if (i < 5) {
        expect(e.status).toBe('PENDENTE');
        await passarEspera(p);
      }
    }
    const e = await ler(p);
    expect(e).toMatchObject({ status: 'FALHOU', proximaTentativaEm: null });
    expect(e.erroMotivo).toMatch(/Desistiu depois de 5 tentativas/);
    enviarTexto.mockImplementation(ok);
  });

  it('o número cair entre a checagem e o envio não gasta tentativa', async () => {
    await esvaziarFila();
    const p = protocolo();
    await confirmar(p, telefone(), ipNovo());
    enviarTexto.mockRejectedValueOnce(new ConflictException('O número não está conectado agora.'));

    await fila.enviarProxima();

    expect(await ler(p)).toMatchObject({ status: 'PENDENTE', tentativas: 0, proximaTentativaEm: null });
    expect(await processarAte(p)).toMatchObject({ status: 'ENVIADA' });
  });

  it('expira o que passou da validade na fila (6 h desde que entrou), não o que só foi criado há muito', async () => {
    await esvaziarFila();
    conectado.value = false;
    try {
      const velha = protocolo();
      const reenfileirada = protocolo();
      await confirmar(velha, telefone(), ipNovo());
      await confirmar(reenfileirada, telefone(), ipNovo());
      const seteHoras = new Date(Date.now() - 7 * 3_600_000);
      await prisma.envioConfirmacao.update({ where: { protocolo: velha }, data: { enfileiradoEm: seteHoras } });
      await prisma.envioConfirmacao.update({ where: { protocolo: reenfileirada }, data: { criadoEm: seteHoras } });

      await fila.tick();

      expect(await ler(velha)).toMatchObject({ status: 'FALHOU', erroMotivo: expect.stringMatching(/6 horas na fila/) });
      expect((await ler(reenfileirada)).status).toBe('PENDENTE');
    } finally {
      conectado.value = true;
    }
  });

  it('reenviar pelo painel: só a que falhou, volta à fila do zero e sai', async () => {
    await esvaziarFila();
    const p = protocolo();
    await confirmar(p, telefone(), ipNovo());
    const { id } = await ler(p);
    await expect(svc.reenviar(id)).rejects.toBeInstanceOf(ConflictException);
    await prisma.envioConfirmacao.update({
      where: { id },
      data: { status: 'FALHOU', tentativas: 5, erroMotivo: 'Desistiu', enfileiradoEm: new Date(Date.now() - 7 * 3_600_000) },
    });

    const r = await svc.reenviar(id);

    expect(r).toMatchObject({ status: 'PENDENTE', tentativas: 0, erroMotivo: null, proximaTentativaEm: null });
    expect(Date.now() - (await ler(p)).enfileiradoEm.getTime()).toBeLessThan(60_000);
    expect(await processarAte(p)).toMatchObject({ status: 'ENVIADA' });
  });

  it('reenviar confere a trava de testes de novo', async () => {
    const p = protocolo();
    await confirmar(p, '18 99999-0001', ipNovo());
    const { id, status } = await ler(p);
    expect(status).toBe('FALHOU');
    await expect(svc.reenviar(id)).rejects.toThrow(/bloqueado pela trava/);
    expect((await ler(p)).status).toBe('FALHOU');
  });
});
