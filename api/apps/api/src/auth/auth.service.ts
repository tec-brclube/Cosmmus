import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@cosmmus/db';
import type { Me, TokenPair } from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import type { GoogleProfilePayload, JwtPayload } from './auth.types';
import {
  conferirDominio,
  duracaoEmSegundos,
  exigirAtivo,
  lerAdministradoresIniciais,
  lerRegrasDominio,
  type RegrasDominio,
} from './acesso.regras';

const REFRESH_BYTES = 48;

function sha256(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

const comFuncoes = { funcoes: { include: { funcao: true } } } satisfies Prisma.UsuarioInclude;

/**
 * Login com o Google e os tokens — o `AuthService` do ERP sem o tenant.
 *
 * | Situação no primeiro login | O que acontece |
 * |---|---|
 * | Conta de fora do domínio (ou fora do Workspace) | Recusada, nem vira pendente |
 * | Tem convite em aberto | Nasce ATIVO com as funções do convite |
 * | E-mail em `ACESSO_ADMINISTRADORES_INICIAIS` e ninguém é Administrador ainda | Nasce ATIVO como Administrador |
 * | O resto | Nasce PENDENTE, sem token, até um administrador aprovar |
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessTtl: number;
  private readonly refreshTtl: number;
  private readonly regras: RegrasDominio;
  private readonly administradoresIniciais: Set<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService,
    private readonly permissoes: PermissoesService,
  ) {
    this.accessTtl = duracaoEmSegundos(config.get<string>('JWT_EXPIRES_IN') || '15m');
    this.refreshTtl = duracaoEmSegundos(config.get<string>('REFRESH_EXPIRES_IN') || '7d');
    this.regras = lerRegrasDominio({ get: (k) => config.get<string>(k) });
    this.administradoresIniciais = lerAdministradoresIniciais(config.get<string>('ACESSO_ADMINISTRADORES_INICIAIS'));
  }

  async loginComGoogle(perfil: GoogleProfilePayload, meta: { ip?: string; userAgent?: string }): Promise<TokenPair> {
    // A regra do domínio vale para todo login, não só o primeiro: quem tinha
    // conta e saiu do Workspace não entra mais.
    conferirDominio(perfil, this.regras);

    let usuario =
      (await this.prisma.usuario.findUnique({ where: { googleId: perfil.googleId }, include: comFuncoes })) ??
      (await this.prisma.usuario.findUnique({ where: { email: perfil.email }, include: comFuncoes }));

    if (!usuario) {
      usuario = await this.criarNoPrimeiroLogin(perfil);
    } else if (usuario.status === 'PENDENTE' && (await this.viraAdministradorInicial(perfil.email))) {
      usuario = await this.prisma.usuario.update({
        where: { id: usuario.id },
        data: { status: 'ATIVO', statusAlteradoEm: new Date(), funcoes: { create: { funcaoId: await this.idAdministrador() } } },
        include: comFuncoes,
      });
      this.logger.warn(`${perfil.email} virou Administrador (ACESSO_ADMINISTRADORES_INICIAIS).`);
    }

    exigirAtivo(usuario.status);

    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        googleId: perfil.googleId,
        ultimoLoginEm: new Date(),
        avatarUrl: perfil.avatarUrl ?? usuario.avatarUrl,
      },
    });
    return this.emitirTokens(usuario.id, meta);
  }

  private async criarNoPrimeiroLogin(perfil: GoogleProfilePayload) {
    const convite = await this.prisma.convite.findFirst({
      where: {
        email: perfil.email,
        aceitoEm: null,
        canceladoEm: null,
        expiraEm: { gt: new Date() },
      },
      orderBy: { criadoEm: 'desc' },
    });
    const administrador = !convite && (await this.viraAdministradorInicial(perfil.email));
    const slugs = convite ? convite.funcoesSlug : administrador ? ['administrador'] : [];
    const funcoes = slugs.length ? await this.prisma.funcao.findMany({ where: { slug: { in: slugs } }, select: { id: true } }) : [];
    const ativo = !!convite || administrador;

    const usuario = await this.prisma.usuario.create({
      data: {
        email: perfil.email,
        nome: perfil.nome,
        avatarUrl: perfil.avatarUrl,
        googleId: perfil.googleId,
        status: ativo ? 'ATIVO' : 'PENDENTE',
        statusAlteradoEm: ativo ? new Date() : null,
        statusAlteradoPorId: convite?.criadoPorId ?? null,
        funcoes: { create: funcoes.map((f) => ({ funcaoId: f.id })) },
      },
      include: comFuncoes,
    });
    if (convite) await this.prisma.convite.update({ where: { id: convite.id }, data: { aceitoEm: new Date() } });
    if (administrador) this.logger.warn(`${perfil.email} entrou como Administrador (ACESSO_ADMINISTRADORES_INICIAIS).`);
    if (!ativo) this.logger.log(`${perfil.email} pediu acesso — aguardando aprovação.`);
    return usuario;
  }

  /**
   * O e-mail está em `ACESSO_ADMINISTRADORES_INICIAIS` e ninguém ativo tem a
   * função Administrador. Só serve para a primeira entrada: depois disso, quem
   * dá acesso é a tela de Usuários.
   */
  private async viraAdministradorInicial(email: string): Promise<boolean> {
    if (!this.administradoresIniciais.has(email)) return false;
    const algum = await this.prisma.usuario.count({
      where: { status: 'ATIVO', funcoes: { some: { funcao: { slug: 'administrador' } } } },
    });
    return algum === 0;
  }

  private async idAdministrador(): Promise<string> {
    return (await this.prisma.funcao.findUniqueOrThrow({ where: { slug: 'administrador' }, select: { id: true } })).id;
  }

  async emitirTokens(usuarioId: string, meta: { ip?: string; userAgent?: string }): Promise<TokenPair> {
    const payload: JwtPayload = { sub: usuarioId };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: this.accessTtl });
    const refreshRaw = randomBytes(REFRESH_BYTES).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        usuarioId,
        tokenHash: sha256(refreshRaw),
        expiraEm: new Date(Date.now() + this.refreshTtl * 1000),
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      },
    });
    return { accessToken, refreshToken: refreshRaw, accessExpiresIn: this.accessTtl };
  }

  /** Troca o refresh token por um par novo (o antigo é revogado: rotação). */
  async refresh(refreshRaw: string, meta: { ip?: string; userAgent?: string }): Promise<TokenPair> {
    const token = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshRaw) },
      include: { usuario: { select: { status: true } } },
    });
    if (!token || token.revogadoEm || token.expiraEm < new Date()) {
      throw new UnauthorizedException('Sessão expirada. Entre de novo.');
    }
    // Desativar revoga os refresh tokens na hora; isto é a segunda trava.
    if (token.usuario.status !== 'ATIVO') throw new UnauthorizedException('Acesso desativado.');
    await this.prisma.refreshToken.update({ where: { id: token.id }, data: { revogadoEm: new Date() } });
    return this.emitirTokens(token.usuarioId, meta);
  }

  async logout(refreshRaw: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshRaw), revogadoEm: null },
      data: { revogadoEm: new Date() },
    });
  }

  async me(userId: string): Promise<Me> {
    const u = await this.prisma.usuario.findUnique({ where: { id: userId }, include: comFuncoes });
    if (!u || u.status !== 'ATIVO') throw new UnauthorizedException();
    const acesso = await this.permissoes.acesso(userId);
    return {
      id: u.id,
      email: u.email,
      nome: u.nome,
      avatarUrl: u.avatarUrl,
      funcoes: u.funcoes.filter((f) => f.funcao.ativo).map((f) => ({ slug: f.funcao.slug, nome: f.funcao.nome })),
      permissoes: await this.permissoes.lista(userId),
      administrador: acesso.tudo,
    };
  }
}
