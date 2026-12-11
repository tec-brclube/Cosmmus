import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { WhatsappWebService } from './whatsapp-web.service';

/**
 * O serviço sem celular, como no ERP: Prisma de mentira e, quando precisa de
 * conexão, um socket falso pendurado no mapa de sessões.
 */

const CONEXAO = {
  id: 'cx1',
  rotulo: 'Principal',
  telefone: '5562988881234',
  nomePerfil: 'Cosmmus',
  status: 'CONECTADO' as const,
  conectadoEm: new Date('2026-12-01T12:00:00Z'),
  ultimaQuedaEm: null,
  ultimoErro: null,
  criadoEm: new Date('2026-11-01T12:00:00Z'),
  atualizadoEm: new Date('2026-12-01T12:00:00Z'),
};

function montar(env: Record<string, string> = {}, conexao: Record<string, unknown> = CONEXAO) {
  let atual: Record<string, unknown> = { ...conexao };
  const atualizar = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
    atual = { ...atual, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
    return atual;
  });
  const apagarChaves = vi.fn(async () => ({ count: 3 }));
  const prisma = {
    conexaoWhatsappWeb: {
      findFirst: vi.fn(async () => atual),
      findUnique: vi.fn(async () => atual),
      create: vi.fn(async () => atual),
      update: atualizar,
    },
    chaveWhatsappWeb: { deleteMany: apagarChaves },
  };
  const config = { get: (k: string) => env[k] };
  const svc = new WhatsappWebService(prisma as never, {} as never, config as never);
  return { svc, prisma, atualizar, apagarChaves };
}

type SessaoFalsa = { qr: string | null };
const sessoes = (svc: WhatsappWebService) => (svc as unknown as { sessoes: Map<string, SessaoFalsa> }).sessoes;

/** Pendura um socket falso na sessão, como se o celular tivesse lido o QR. */
function conectarFalso(svc: WhatsappWebService, existe = true) {
  const sock = {
    user: { id: '5562988881234:3@s.whatsapp.net' },
    onWhatsApp: vi.fn(async (...jids: string[]) => [{ jid: jids[0], exists: existe }]),
    sendMessage: vi.fn(async () => ({ key: { id: 'MSG1' }, message: { conversation: 'oi' } })),
    logout: vi.fn(async () => undefined),
    end: vi.fn(),
  };
  sessoes(svc).set('cx1', {
    sock,
    qr: null,
    qrExibido: false,
    tentativas: 0,
    timer: null,
    encerrando: false,
    enviadas: new Map(),
    salvando: Promise.resolve(),
  } as never);
  return sock;
}

describe('WhatsappWebService — envio', () => {
  it('🔒 fora de produção sem lista de destinos, recusa antes de tocar no WhatsApp', async () => {
    const m = montar();
    const sock = conectarFalso(m.svc);

    await expect(m.svc.enviarTexto('62988881234', 'oi')).rejects.toThrow(/WHATSAPP_WEB_SOMENTE_PARA/);
    expect(sock.onWhatsApp).not.toHaveBeenCalled();
    expect(sock.sendMessage).not.toHaveBeenCalled();
  });

  it('número fora da lista é recusado', async () => {
    const m = montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' });
    const sock = conectarFalso(m.svc);

    await expect(m.svc.enviarTexto('11987654321', 'oi')).rejects.toThrow(/não está em WHATSAPP_WEB_SOMENTE_PARA/);
    expect(sock.sendMessage).not.toHaveBeenCalled();
  });

  it('número da lista sai: pergunta com e sem o nono dígito e devolve o id da mensagem', async () => {
    const m = montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' });
    const sock = conectarFalso(m.svc);

    const r = await m.svc.enviarTexto('(62) 98888-1234', 'Teste da Cosmmus');

    expect(r).toEqual({ idExterno: 'MSG1', conexaoId: 'cx1' });
    expect(sock.onWhatsApp).toHaveBeenCalledWith('5562988881234@s.whatsapp.net', '556288881234@s.whatsapp.net');
    expect(sock.sendMessage).toHaveBeenCalledWith('5562988881234@s.whatsapp.net', { text: 'Teste da Cosmmus' });
  });

  it('o JID confirmado é reaproveitado: o segundo envio não pergunta de novo', async () => {
    const m = montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' });
    const sock = conectarFalso(m.svc);

    await m.svc.enviarTexto('62988881234', 'um');
    await m.svc.enviarTexto('62988881234', 'dois');

    expect(sock.onWhatsApp).toHaveBeenCalledTimes(1);
    expect(sock.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('número sem WhatsApp não é mandado às cegas, e a próxima tentativa pergunta de novo', async () => {
    const m = montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' });
    const sock = conectarFalso(m.svc, false);

    await expect(m.svc.enviarTexto('62988881234', 'oi')).rejects.toThrow(/não tem WhatsApp/);
    await expect(m.svc.enviarTexto('62988881234', 'oi')).rejects.toThrow(/não tem WhatsApp/);
    expect(sock.onWhatsApp).toHaveBeenCalledTimes(2);
    expect(sock.sendMessage).not.toHaveBeenCalled();
  });

  it('telefone que não é telefone é recusado', async () => {
    const m = montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' });
    conectarFalso(m.svc);

    await expect(m.svc.enviarTexto('123', 'oi')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('em produção, sem lista, sai para qualquer número', async () => {
    const m = montar({ NODE_ENV: 'production' });
    const sock = conectarFalso(m.svc);

    await m.svc.enviarTexto('11987654321', 'oi');

    expect(sock.sendMessage).toHaveBeenCalledWith('5511987654321@s.whatsapp.net', { text: 'oi' });
  });

  it('sem conexão viva, diz que não está conectado', async () => {
    const m = montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' });

    expect(m.svc.conectada()).toBeNull();
    await expect(m.svc.enviarTexto('62988881234', 'oi')).rejects.toThrow(/não está conectado/);
  });
});

describe('WhatsappWebService — conectar e desconectar', () => {
  it('conectar num servidor sem WHATSAPP_WEB_ATIVO é recusado: só um processo segura o número', async () => {
    const m = montar();

    await expect(m.svc.conectar()).rejects.toBeInstanceOf(ConflictException);
    await expect(m.svc.conectar()).rejects.toThrow(/WHATSAPP_WEB_ATIVO/);
    expect(sessoes(m.svc).size).toBe(0);
  });

  it('conectar com a sessão já aberta não abre outra', async () => {
    const m = montar({ WHATSAPP_WEB_ATIVO: 'true' });
    const sock = conectarFalso(m.svc);

    const r = await m.svc.conectar();

    expect(r.status).toBe('CONECTADO');
    expect(sessoes(m.svc).get('cx1')).toMatchObject({ sock });
  });

  it('desconectar remove o aparelho do celular, fecha o socket e apaga todas as chaves', async () => {
    const m = montar();
    const sock = conectarFalso(m.svc);

    const r = await m.svc.desconectar();

    expect(sock.logout).toHaveBeenCalled();
    expect(sock.end).toHaveBeenCalled();
    expect(m.apagarChaves).toHaveBeenCalledWith({ where: { conexaoId: 'cx1' } });
    expect(r.status).toBe('DESCONECTADO');
    expect(m.svc.conectada()).toBeNull();
  });

  it('desconectar sem sessão aberta neste processo ainda apaga as chaves', async () => {
    const m = montar({}, { ...CONEXAO, status: 'CAIU' });

    const r = await m.svc.desconectar();

    expect(m.apagarChaves).toHaveBeenCalledWith({ where: { conexaoId: 'cx1' } });
    expect(r.status).toBe('DESCONECTADO');
  });

  it('o logout que falha (celular já removeu o aparelho) não impede de desconectar', async () => {
    const m = montar();
    const sock = conectarFalso(m.svc);
    sock.logout.mockRejectedValueOnce(new Error('Connection Closed'));

    await expect(m.svc.desconectar()).resolves.toMatchObject({ status: 'DESCONECTADO' });
    expect(m.apagarChaves).toHaveBeenCalled();
  });
});

describe('WhatsappWebService — estado do painel', () => {
  it('o QR só aparece enquanto há sessão esperando QR', async () => {
    const m = montar({ WHATSAPP_WEB_ATIVO: 'true' }, { ...CONEXAO, status: 'AGUARDANDO_QR' });
    expect((await m.svc.estado()).conexao.qr).toBeNull();

    conectarFalso(m.svc);
    sessoes(m.svc).get('cx1')!.qr = 'data:image/png;base64,QR';

    const e = await m.svc.estado();
    expect(e.conexao.qr).toBe('data:image/png;base64,QR');
    expect(e.ativoNesteServidor).toBe(true);
  });

  it('🔒 fora de produção sem lista, a tela mostra "restrito a nenhum", não "sem trava"', async () => {
    expect((await montar().svc.estado()).somentePara).toEqual([]);
    expect((await montar({ NODE_ENV: 'production' }).svc.estado()).somentePara).toBeNull();
  });

  it('a lista aparece mascarada', async () => {
    const e = await montar({ WHATSAPP_WEB_SOMENTE_PARA: '62988881234' }).svc.estado();
    expect(e.somentePara).toHaveLength(1);
    expect(e.somentePara![0]).not.toContain('88881234');
  });
});
