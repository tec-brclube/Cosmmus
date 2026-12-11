import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Browsers,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  makeWASocket,
  type ConnectionState,
  type WAMessageKey,
  type WASocket,
  type proto,
} from 'baileys';
import { toDataURL } from 'qrcode';
import type { ConexaoWhatsappWeb } from '@cosmmus/db';
import type { ConexaoWhatsappWebResumo, EstadoWhatsappWeb } from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { sessaoNoBanco, type ArmazemChaves } from './whatsapp-web-sessao';
import {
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
  type ChecagemDestino,
} from './whatsapp-web.regras';

/** Por quanto tempo o JID confirmado de um telefone é reaproveitado sem perguntar ao WhatsApp. */
const VALIDADE_JID_MS = 6 * 60 * 60 * 1000;
const LIMITE_CACHE_ENVIADAS = 200;
const ROTULO_PRINCIPAL = 'Principal';

/** O que o servidor segura enquanto a conexão está viva. */
interface Sessao {
  sock: WASocket | null;
  /** O QR atual, já como imagem. Troca a cada ~20 s enquanto ninguém lê. */
  qr: string | null;
  /** Chegou algum QR nesta tentativa — distingue "ninguém leu" de "recusado antes do QR". */
  qrExibido: boolean;
  tentativas: number;
  timer: NodeJS.Timeout | null;
  /** Alguém pediu para desconectar — o `close` que vem depois não é queda. */
  encerrando: boolean;
  /** Mensagens mandadas há pouco, para o reenvio que o WhatsApp às vezes pede. */
  enviadas: Map<string, proto.IMessage>;
  /** A última gravação da sessão em andamento. */
  salvando: Promise<void>;
}

/** Entrega/leitura de uma mensagem nossa. */
export interface StatusDoNumero {
  idExterno: string;
  status: 'ENTREGUE' | 'LIDA' | 'FALHOU';
}

/**
 * Quem ouve o número. O módulo do WhatsApp Web **não importa** quem o usa — é a
 * fila de confirmações que se registra aqui (`registrarOuvinte`), no
 * `onModuleInit` dela. A dependência fica num sentido só, como no ERP.
 */
export interface OuvinteWhatsappWeb {
  aoAtualizarStatus(ev: StatusDoNumero): Promise<void>;
}

type LoggerBaileys = NonNullable<Parameters<typeof makeWASocket>[0]['logger']>;

/**
 * O número do celular conectado como aparelho vinculado (o mecanismo do
 * WhatsApp Web), pela biblioteca Baileys. É o `WhatsappWebService` do ERP do
 * BR Clube reduzido ao que este serviço usa: **uma** conexão (a principal),
 * conectar por QR, manter de pé e mandar texto. Sem inbox, sem multi-tenant.
 *
 * ⚠️ **Só um processo pode segurar a conexão.** Dois servidores com a mesma
 * sessão derrubam um ao outro (código 440). Por isso o canal só liga onde
 * `WHATSAPP_WEB_ATIVO=true`.
 */
@Injectable()
export class WhatsappWebService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsappWebService.name);
  private readonly sessoes = new Map<string, Sessao>();
  private readonly ouvintes: OuvinteWhatsappWeb[] = [];
  /** Telefone → JID confirmado pelo WhatsApp, com validade (`jidDoTelefone`). */
  private readonly jidsConhecidos = new Map<string, { jid: string; ate: number }>();
  readonly ativoNesteServidor: boolean;
  private readonly somentePara: string[] | null;
  private readonly producao: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    config: ConfigService,
  ) {
    this.ativoNesteServidor = config.get<string>('WHATSAPP_WEB_ATIVO') === 'true';
    this.somentePara = lerSomentePara(config.get<string>('WHATSAPP_WEB_SOMENTE_PARA'));
    this.producao = config.get<string>('NODE_ENV') === 'production';
  }

  /**
   * Na subida, retoma a conexão se ela estava de pé. A que esperava QR volta
   * para DESCONECTADO: ninguém está olhando o painel para ler um QR novo.
   */
  async onModuleInit(): Promise<void> {
    if (!this.ativoNesteServidor) {
      this.logger.warn('WHATSAPP_WEB_ATIVO não é "true": este processo não conecta nem envia.');
      return;
    }
    this.logger.log(
      `Canal WhatsApp Web ativo neste servidor.${
        this.somentePara ? ` Envio restrito a ${this.somentePara.length} número(s).` : ''
      }`,
    );
    if (!this.somentePara && !this.producao) {
      this.logger.warn('Fora de produção e sem WHATSAPP_WEB_SOMENTE_PARA: nenhuma mensagem será enviada.');
    }
    const c = await this.principal();
    if (c.status === 'AGUARDANDO_QR') await this.gravarStatus(c.id, { status: 'DESCONECTADO' });
    if (c.status === 'CONECTADO' || c.status === 'CAIU') {
      void this.abrir(c.id).catch((err) => this.logger.error(`Falha ao retomar ${c.id}: ${mensagemDe(err)}`));
    }
  }

  /** Fecha o socket sem deslogar — na próxima subida a sessão volta sem QR. */
  onModuleDestroy(): void {
    for (const s of this.sessoes.values()) {
      s.encerrando = true;
      if (s.timer) clearTimeout(s.timer);
      s.sock?.end(undefined);
    }
    this.sessoes.clear();
  }

  registrarOuvinte(ouvinte: OuvinteWhatsappWeb): void {
    this.ouvintes.push(ouvinte);
  }

  // ── Painel ───────────────────────────────────────────────────────────────

  async estado(): Promise<EstadoWhatsappWeb> {
    return {
      ativoNesteServidor: this.ativoNesteServidor,
      producao: this.producao,
      // Fora de produção, sem lista não sai nada — o painel precisa dizer isso, não sugerir "sem trava".
      somentePara: this.somentePara?.map(mascararTelefone) ?? (this.producao ? null : []),
      conexao: this.resumo(await this.principal()),
    };
  }

  /** Começa a conectar: o painel passa a mostrar o QR (ou volta direto, se já há sessão). */
  async conectar(): Promise<ConexaoWhatsappWebResumo> {
    this.exigirAtivo();
    const c = await this.principal();
    if (this.sessoes.has(c.id)) return this.resumo(c);
    await this.abrir(c.id);
    return this.resumo(await this.principal());
  }

  /**
   * Desconecta de verdade: remove o aparelho do celular (`logout`) e apaga as
   * chaves. Para voltar, só com QR novo.
   */
  async desconectar(): Promise<ConexaoWhatsappWebResumo> {
    const c = await this.principal();
    const s = this.sessoes.get(c.id);
    if (s) {
      s.encerrando = true;
      if (s.timer) clearTimeout(s.timer);
      await s.sock?.logout().catch(() => undefined);
      s.sock?.end(undefined);
      await s.salvando;
      this.sessoes.delete(c.id);
    }
    this.jidsConhecidos.clear();
    await this.prisma.chaveWhatsappWeb.deleteMany({ where: { conexaoId: c.id } });
    const atualizada = await this.prisma.conexaoWhatsappWeb.update({
      where: { id: c.id },
      data: { status: 'DESCONECTADO', ultimoErro: null },
    });
    return this.resumo(atualizada);
  }

  // ── Envio ────────────────────────────────────────────────────────────────

  /** A trava de destinos (`WHATSAPP_WEB_SOMENTE_PARA`) para um telefone já normalizado. */
  checarDestino(e164: string): ChecagemDestino {
    return checarDestino(e164, this.somentePara, this.producao);
  }

  /** A conexão principal está de pé **neste processo** — é o que a fila pergunta. */
  conectada(): { conexaoId: string } | null {
    for (const [conexaoId, s] of this.sessoes) if (s.sock?.user) return { conexaoId };
    return null;
  }

  /**
   * Manda um texto pelo número. Devolve o id da mensagem no WhatsApp.
   *
   * Pergunta ao WhatsApp qual JID existe (com e sem o nono dígito) antes de
   * mandar: para o JID errado a mensagem não dá erro — só não chega.
   */
  async enviarTexto(telefone: string, texto: string): Promise<{ idExterno: string; conexaoId: string }> {
    const viva = this.conectada();
    if (!viva) throw new ConflictException('O número não está conectado agora.');
    const s = this.sessoes.get(viva.conexaoId)!;
    const jid = await this.jidDoTelefone(s, telefone);
    const enviada = await s.sock!.sendMessage(jid, { text: texto });
    const idExterno = enviada?.key.id;
    if (!idExterno) throw new Error('O WhatsApp não devolveu o id da mensagem.');
    if (enviada.message) this.lembrar(s, idExterno, enviada.message);
    return { idExterno, conexaoId: viva.conexaoId };
  }

  // ── Conexão ──────────────────────────────────────────────────────────────

  private async abrir(id: string): Promise<void> {
    const anterior = this.sessoes.get(id);
    const s: Sessao = {
      sock: null,
      qr: null,
      qrExibido: false,
      tentativas: anterior?.tentativas ?? 0,
      timer: null,
      encerrando: false,
      enviadas: anterior?.enviadas ?? new Map(),
      salvando: Promise.resolve(),
    };
    this.sessoes.set(id, s);

    const { state, salvarCreds } = await sessaoNoBanco(this.armazem(id), this.crypto);
    // Sessão nova: o QR leva uns segundos para chegar. Marcar já evita o "cliquei e nada aconteceu".
    if (!state.creds.me) await this.gravarStatus(id, { status: 'AGUARDANDO_QR', ultimoErro: null });
    const logger = loggerDoBaileys(this.logger);
    // A versão do WhatsApp Web muda; com uma velha demais o servidor recusa (405).
    const versao = await this.versaoWhatsappWeb(id);

    const sock = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
      ...(versao ? { version: versao } : {}),
      logger,
      browser: Browsers.ubuntu('Cosmmus Site'),
      // 🚨 Sem isto o celular para de tocar notificação: o WhatsApp acha que o
      // dono está com o computador aberto. Este serviço só manda.
      markOnlineOnConnect: false,
      syncFullHistory: false,
      getMessage: async (key: WAMessageKey) => (key.id ? s.enviadas.get(key.id) : undefined),
    });
    s.sock = sock;

    // 🚨 Status de contato que chega como `<status>` precisa ser confirmado: o Baileys 7.0.0-rc14 não confirma, e o
    // WhatsApp derruba a conexão uns 50 minutos depois (WhiskeySockets/Baileys #2858). Mesma correção do ERP —
    // conferir ao trocar a versão do Baileys.
    sock.ws.on('CB:status', (node: Parameters<typeof sock.sendMessageAck>[0]) => {
      void sock.sendMessageAck(node).catch((err) => this.logger.warn(`[${id}] falha ao confirmar um status: ${mensagemDe(err)}`));
    });

    sock.ev.on('creds.update', () => {
      s.salvando = s.salvando
        .then(salvarCreds)
        .catch((err) => this.logger.error(`[${id}] falha ao salvar a sessão: ${mensagemDe(err)}`));
    });
    sock.ev.on('connection.update', (u) => {
      void this.aoMudarConexao(id, s, u, Boolean(state.creds.me)).catch((err) =>
        this.logger.error(`[${id}] falha ao tratar a conexão: ${mensagemDe(err)}`),
      );
    });
    sock.ev.on('messages.update', (atualizacoes) => {
      for (const a of atualizacoes) {
        const novo = statusEnvioDoBaileys(a.update.status);
        if (!a.key.fromMe || !a.key.id || !novo) continue;
        const ev: StatusDoNumero = { idExterno: a.key.id, status: novo };
        for (const o of this.ouvintes) {
          void o.aoAtualizarStatus(ev).catch((err) => this.logger.error(`Falha no ouvinte: ${mensagemDe(err)}`));
        }
      }
    });
  }

  /** A versão do WhatsApp Web a informar ao conectar (`escolherVersaoWhatsappWeb`). */
  private async versaoWhatsappWeb(id: string): Promise<[number, number, number] | undefined> {
    // Sem prazo, uma consulta pendurada seguraria a conexão para sempre.
    const doWhatsappWeb = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) });
    const doBaileys = doWhatsappWeb.isLatest ? null : await fetchLatestBaileysVersion({ signal: AbortSignal.timeout(10_000) });
    const versao = escolherVersaoWhatsappWeb(doWhatsappWeb, doBaileys);
    if (!doWhatsappWeb.isLatest) {
      this.logger.warn(`[${id}] versão do WhatsApp Web indisponível; usando ${versao?.join('.') ?? 'a embutida no Baileys'}.`);
    }
    return versao;
  }

  private async aoMudarConexao(id: string, s: Sessao, u: Partial<ConnectionState>, tinhaSessao: boolean): Promise<void> {
    // Evento de um socket antigo (já substituído ou encerrado): ignora.
    if (s.encerrando || this.sessoes.get(id) !== s) return;

    if (u.qr) {
      s.qr = await toDataURL(u.qr, { margin: 1, width: 280 });
      s.qrExibido = true;
      await this.gravarStatus(id, { status: 'AGUARDANDO_QR' });
    }

    if (u.connection === 'open') {
      s.qr = null;
      s.tentativas = 0;
      const user = s.sock?.user;
      await this.gravarStatus(id, {
        status: 'CONECTADO',
        conectadoEm: new Date(),
        telefone: telefoneDoJid(user?.id),
        nomePerfil: user?.name ?? user?.notify ?? null,
        ultimoErro: null,
      });
      this.logger.log(`[${id}] conectado como ${mascararTelefone(telefoneDoJid(user?.id) ?? '?')}.`);
      return;
    }

    if (u.connection !== 'close') return;

    const erro = u.lastDisconnect?.error as { message?: string; output?: { statusCode?: number } } | undefined;
    const codigo = erro?.output?.statusCode;
    // O código vai para o log sempre: o motivo mostrado no painel é uma tradução.
    this.logger.warn(`[${id}] conexão fechada: código ${codigo ?? '-'} (${erro?.message ?? 'sem mensagem'}).`);
    const decisao = decidirAposQueda(codigo, !tinhaSessao && !s.sock?.user, s.qrExibido, erro?.message);
    s.sock = null;
    s.qr = null;
    const conexao = await this.prisma.conexaoWhatsappWeb.findUnique({ where: { id } });
    if (!conexao) return;
    const estavaConectada = conexao.status === 'CONECTADO';

    switch (decisao.acao) {
      case 'reabrir-ja':
        // 🚨 O 515 chega logo depois de ler o QR — às vezes antes de a sessão nova
        // terminar de gravar. Reabrir sem esperar leria a sessão velha e pediria QR de novo.
        await s.salvando;
        await this.abrir(id);
        return;

      case 'reconectar': {
        s.tentativas += 1;
        await this.gravarStatus(id, {
          status: 'CAIU',
          ultimaQuedaEm: estavaConectada ? new Date() : undefined,
          ultimoErro: decisao.motivo,
        });
        const espera = esperaReconexaoMs(s.tentativas);
        this.logger.warn(`[${id}] ${decisao.motivo} Nova tentativa em ${espera / 1000}s.`);
        s.timer = setTimeout(() => {
          if (s.encerrando) return;
          void this.abrir(id).catch((err) => this.logger.error(`[${id}] reconexão falhou: ${mensagemDe(err)}`));
        }, espera);
        return;
      }

      case 'encerrar-sessao':
        this.sessoes.delete(id);
        await s.salvando;
        await this.prisma.chaveWhatsappWeb.deleteMany({ where: { conexaoId: id } });
        await this.gravarStatus(id, {
          status: 'DESCONECTADO',
          ultimaQuedaEm: estavaConectada ? new Date() : undefined,
          ultimoErro: decisao.motivo,
        });
        this.logger.warn(`[${id}] ${decisao.motivo}`);
        return;

      case 'parar':
        this.sessoes.delete(id);
        await this.gravarStatus(id, {
          status: 'CAIU',
          ultimaQuedaEm: estavaConectada ? new Date() : undefined,
          ultimoErro: decisao.motivo,
        });
        this.logger.error(`[${id}] ${decisao.motivo}`);
        return;
    }
  }

  // ── Apoio ────────────────────────────────────────────────────────────────

  /** A conexão principal. Criada na primeira vez — este serviço tem um número só. */
  private async principal(): Promise<ConexaoWhatsappWeb> {
    const existente = await this.prisma.conexaoWhatsappWeb.findFirst({ orderBy: { criadoEm: 'asc' } });
    return existente ?? this.prisma.conexaoWhatsappWeb.create({ data: { rotulo: ROTULO_PRINCIPAL } });
  }

  private exigirAtivo(): void {
    if (!this.ativoNesteServidor) {
      throw new ConflictException('O WhatsApp Web não está ativo neste servidor (WHATSAPP_WEB_ATIVO).');
    }
  }

  private async jidDoTelefone(s: Sessao, telefone: string): Promise<string> {
    const destino = normalizarTelefoneBR(telefone);
    if (!destino) throw new BadRequestException(`Telefone inválido: ${telefone}`);
    const trava = this.checarDestino(destino);
    if (!trava.ok) throw new BadRequestException(trava.motivo);
    // A resposta do WhatsApp fica guardada por algumas horas: só a positiva — número
    // sem WhatsApp volta a ser consultado.
    const guardado = this.jidsConhecidos.get(destino);
    if (guardado && guardado.ate > Date.now()) return guardado.jid;
    const existe = (await s.sock!.onWhatsApp(...jidsCandidatos(destino))) ?? [];
    const jid = existe.find((r) => r.exists)?.jid;
    if (!jid) throw new BadRequestException(`${mascararTelefone(destino)} não tem WhatsApp.`);
    if (this.jidsConhecidos.size > 5000) {
      for (const [k, v] of this.jidsConhecidos) if (v.ate <= Date.now()) this.jidsConhecidos.delete(k);
    }
    this.jidsConhecidos.set(destino, { jid, ate: Date.now() + VALIDADE_JID_MS });
    return jid;
  }

  private lembrar(s: Sessao, id: string, mensagem: proto.IMessage): void {
    s.enviadas.set(id, mensagem);
    if (s.enviadas.size > LIMITE_CACHE_ENVIADAS) {
      const maisAntiga = s.enviadas.keys().next().value;
      if (maisAntiga) s.enviadas.delete(maisAntiga);
    }
  }

  private armazem(conexaoId: string): ArmazemChaves {
    const tabela = this.prisma.chaveWhatsappWeb;
    return {
      ler: async (chave) =>
        (await tabela.findUnique({ where: { conexaoId_chave: { conexaoId, chave } } }))?.valorEnc ?? null,
      gravar: async (chave, valorEnc) => {
        await tabela.upsert({
          where: { conexaoId_chave: { conexaoId, chave } },
          create: { conexaoId, chave, valorEnc },
          update: { valorEnc },
        });
      },
      apagar: async (chave) => {
        await tabela.deleteMany({ where: { conexaoId, chave } });
      },
    };
  }

  private async gravarStatus(
    id: string,
    dados: Partial<Pick<ConexaoWhatsappWeb, 'status' | 'conectadoEm' | 'telefone' | 'nomePerfil' | 'ultimoErro'>> & {
      ultimaQuedaEm?: Date;
    },
  ): Promise<void> {
    await this.prisma.conexaoWhatsappWeb.update({ where: { id }, data: dados });
  }

  private resumo(c: ConexaoWhatsappWeb): ConexaoWhatsappWebResumo {
    return {
      id: c.id,
      rotulo: c.rotulo,
      telefone: c.telefone,
      nomePerfil: c.nomePerfil,
      status: c.status,
      conectadoEm: c.conectadoEm?.toISOString() ?? null,
      ultimaQuedaEm: c.ultimaQuedaEm?.toISOString() ?? null,
      ultimoErro: c.ultimoErro,
      qr: this.sessoes.get(c.id)?.qr ?? null,
    };
  }
}

function mensagemDe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * O Baileys pede um logger no formato do pino. Em vez de trazer o pino, repassa
 * ao `Logger` do Nest — e só o que importa: o Baileys é falante demais em `info`.
 */
export function loggerDoBaileys(nest: Logger): LoggerBaileys {
  const texto = (obj: unknown, msg?: string) => msg ?? (typeof obj === 'string' ? obj : JSON.stringify(obj));
  const logger: LoggerBaileys = {
    level: 'warn',
    child: () => logger,
    trace: () => undefined,
    debug: () => undefined,
    info: () => undefined,
    warn: (obj: unknown, msg?: string) => nest.warn(`[baileys] ${texto(obj, msg)}`),
    error: (obj: unknown, msg?: string) => nest.error(`[baileys] ${texto(obj, msg)}`),
  };
  return logger;
}
