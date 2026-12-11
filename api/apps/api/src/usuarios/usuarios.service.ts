import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@cosmmus/db';
import { ehFuncaoComTudo, type AprovarUsuario, type ConviteResumo, type CriarConvite, type DefinirFuncoes, type UsuarioResumo } from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';
import { PermissoesService } from '../permissoes/permissoes.service';
import { lerRegrasDominio } from '../auth/acesso.regras';

/** O convite vale 7 dias, como no ERP. */
const VALIDADE_CONVITE_MS = 7 * 24 * 60 * 60 * 1000;

const selecaoUsuario = {
  id: true,
  email: true,
  nome: true,
  avatarUrl: true,
  status: true,
  ultimoLoginEm: true,
  criadoEm: true,
  statusAlteradoEm: true,
  funcoes: { select: { funcao: { select: { slug: true, nome: true, ativo: true } } } },
} satisfies Prisma.UsuarioSelect;

type LinhaUsuario = Prisma.UsuarioGetPayload<{ select: typeof selecaoUsuario }>;

const ORDEM_STATUS = { PENDENTE: 0, ATIVO: 1, DESATIVADO: 2 } as const;

function resumo(u: LinhaUsuario): UsuarioResumo {
  return {
    id: u.id,
    email: u.email,
    nome: u.nome,
    avatarUrl: u.avatarUrl,
    status: u.status,
    funcoes: u.funcoes.map((f) => f.funcao),
    ultimoLoginEm: u.ultimoLoginEm?.toISOString() ?? null,
    criadoEm: u.criadoEm.toISOString(),
    statusAlteradoEm: u.statusAlteradoEm?.toISOString() ?? null,
  };
}

/**
 * Quem entra na área administrativa (Configurações › Usuários) — o
 * `UsuariosService` do ERP sem tenant e sem superadmin. As travas:
 * - aprovar exige ao menos uma função, no mesmo ato;
 * - ninguém desativa a si mesmo nem muda as próprias funções;
 * - só um Administrador dá ou tira a função Administrador;
 * - sempre fica ao menos uma pessoa ativa com Administrador.
 */
@Injectable()
export class UsuariosService {
  private readonly dominio: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly permissoes: PermissoesService,
    config: ConfigService,
  ) {
    this.dominio = lerRegrasDominio({ get: (k) => config.get<string>(k) }).dominio;
  }

  async listar(): Promise<UsuarioResumo[]> {
    const linhas = await this.prisma.usuario.findMany({ select: selecaoUsuario, orderBy: { nome: 'asc' } });
    return linhas.sort((a, b) => ORDEM_STATUS[a.status] - ORDEM_STATUS[b.status]).map(resumo);
  }

  async porId(id: string): Promise<UsuarioResumo> {
    const u = await this.prisma.usuario.findUnique({ where: { id }, select: selecaoUsuario });
    if (!u) throw new NotFoundException('Usuário não encontrado.');
    return resumo(u);
  }

  async aprovar(id: string, body: AprovarUsuario, quemPede: string): Promise<UsuarioResumo> {
    const u = await this.porId(id);
    if (u.status !== 'PENDENTE') throw new ConflictException('Só dá para aprovar quem está aguardando aprovação.');
    const funcoes = await this.funcoesValidas(body.funcoesSlug, quemPede);
    await this.prisma.$transaction([
      this.prisma.usuarioFuncao.deleteMany({ where: { usuarioId: id } }),
      this.prisma.usuarioFuncao.createMany({ data: funcoes.map((f) => ({ usuarioId: id, funcaoId: f.id })) }),
      this.prisma.usuario.update({
        where: { id },
        data: { status: 'ATIVO', statusAlteradoEm: new Date(), statusAlteradoPorId: quemPede },
      }),
    ]);
    this.permissoes.invalidar();
    return this.porId(id);
  }

  async definirFuncoes(id: string, body: DefinirFuncoes, quemPede: string): Promise<UsuarioResumo> {
    if (id === quemPede) throw new ForbiddenException('Ninguém muda as próprias funções — peça a outro administrador.');
    const u = await this.porId(id);
    const novas = await this.funcoesValidas(body.funcoesSlug, quemPede, u.funcoes.map((f) => f.slug));
    const tinhaAdmin = u.funcoes.some((f) => ehFuncaoComTudo(f.slug));
    const ficaAdmin = novas.some((f) => ehFuncaoComTudo(f.slug));
    if (tinhaAdmin && !ficaAdmin) {
      await this.exigirAdministrador(quemPede, 'Só um Administrador tira a função Administrador de alguém.');
      if (u.status === 'ATIVO') await this.exigirOutroAdministrador(id);
    }
    await this.prisma.$transaction([
      this.prisma.usuarioFuncao.deleteMany({ where: { usuarioId: id } }),
      this.prisma.usuarioFuncao.createMany({ data: novas.map((f) => ({ usuarioId: id, funcaoId: f.id })) }),
    ]);
    this.permissoes.invalidar();
    return this.porId(id);
  }

  async desativar(id: string, quemPede: string): Promise<UsuarioResumo> {
    if (id === quemPede) throw new BadRequestException('Você não pode desativar o seu próprio acesso.');
    const u = await this.porId(id);
    if (u.status === 'DESATIVADO') throw new ConflictException('Este acesso já está desativado.');
    if (u.status === 'ATIVO' && u.funcoes.some((f) => ehFuncaoComTudo(f.slug))) {
      await this.exigirAdministrador(quemPede, 'Só um Administrador desativa outro Administrador.');
      await this.exigirOutroAdministrador(id);
    }
    await this.prisma.$transaction([
      this.prisma.usuario.update({
        where: { id },
        data: { status: 'DESATIVADO', statusAlteradoEm: new Date(), statusAlteradoPorId: quemPede },
      }),
      // Sai na hora: o refresh deixa de valer, e as permissões (sem cache) já negam tudo.
      this.prisma.refreshToken.updateMany({ where: { usuarioId: id, revogadoEm: null }, data: { revogadoEm: new Date() } }),
    ]);
    this.permissoes.invalidar();
    return this.porId(id);
  }

  async reativar(id: string, quemPede: string): Promise<UsuarioResumo> {
    const u = await this.porId(id);
    if (u.status !== 'DESATIVADO') throw new ConflictException('Só dá para reativar um acesso desativado.');
    if (u.funcoes.some((f) => ehFuncaoComTudo(f.slug))) {
      await this.exigirAdministrador(quemPede, 'Só um Administrador reativa um Administrador.');
    }
    await this.prisma.usuario.update({
      where: { id },
      data: { status: 'ATIVO', statusAlteradoEm: new Date(), statusAlteradoPorId: quemPede },
    });
    this.permissoes.invalidar();
    return this.porId(id);
  }

  // ── Convites ─────────────────────────────────────────────────────────────

  async listarConvites(): Promise<ConviteResumo[]> {
    const [convites, funcoes] = await Promise.all([
      this.prisma.convite.findMany({
        where: { aceitoEm: null, canceladoEm: null, expiraEm: { gt: new Date() } },
        orderBy: { criadoEm: 'desc' },
      }),
      this.prisma.funcao.findMany({ select: { slug: true, nome: true } }),
    ]);
    const nomeDa = new Map(funcoes.map((f) => [f.slug, f.nome]));
    const autores = await this.prisma.usuario.findMany({
      where: { id: { in: convites.map((c) => c.criadoPorId).filter((x): x is string => !!x) } },
      select: { id: true, nome: true },
    });
    const autor = new Map(autores.map((a) => [a.id, a.nome]));
    return convites.map((c) => ({
      id: c.id,
      email: c.email,
      funcoes: c.funcoesSlug.map((slug) => ({ slug, nome: nomeDa.get(slug) ?? slug })),
      expiraEm: c.expiraEm.toISOString(),
      criadoEm: c.criadoEm.toISOString(),
      criadoPor: c.criadoPorId ? (autor.get(c.criadoPorId) ?? null) : null,
    }));
  }

  async criarConvite(body: CriarConvite, quemPede: string): Promise<ConviteResumo> {
    if (body.email.split('@')[1] !== this.dominio) {
      throw new BadRequestException(`Só dá para convidar e-mails @${this.dominio}.`);
    }
    const existente = await this.prisma.usuario.findUnique({ where: { email: body.email }, select: { status: true } });
    if (existente) {
      throw new ConflictException(
        existente.status === 'PENDENTE'
          ? 'Esta pessoa já pediu acesso: aprove-a na lista de pendentes.'
          : 'Esta pessoa já tem acesso. Ajuste as funções dela na lista de usuários.',
      );
    }
    const aberto = await this.prisma.convite.findFirst({
      where: { email: body.email, aceitoEm: null, canceladoEm: null, expiraEm: { gt: new Date() } },
    });
    if (aberto) throw new ConflictException('Já existe um convite em aberto para este e-mail. Cancele-o para convidar de novo.');
    const funcoes = await this.funcoesValidas(body.funcoesSlug, quemPede);
    const c = await this.prisma.convite.create({
      data: {
        email: body.email,
        funcoesSlug: funcoes.map((f) => f.slug),
        expiraEm: new Date(Date.now() + VALIDADE_CONVITE_MS),
        criadoPorId: quemPede,
      },
    });
    return (await this.listarConvites()).find((x) => x.id === c.id)!;
  }

  async cancelarConvite(id: string): Promise<{ ok: true }> {
    const c = await this.prisma.convite.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Convite não encontrado.');
    if (c.aceitoEm) throw new ConflictException('Este convite já foi usado.');
    if (!c.canceladoEm) await this.prisma.convite.update({ where: { id }, data: { canceladoEm: new Date() } });
    return { ok: true };
  }

  // ── Travas ───────────────────────────────────────────────────────────────

  /**
   * As funções pedidas existem e estão ativas (as que a pessoa já tinha podem
   * continuar mesmo inativas). Dar Administrador só um Administrador dá.
   */
  private async funcoesValidas(slugs: string[], quemPede: string, jaTinha: string[] = []) {
    const unicos = [...new Set(slugs)];
    const funcoes = await this.prisma.funcao.findMany({ where: { slug: { in: unicos } }, select: { id: true, slug: true, nome: true, ativo: true } });
    const faltando = unicos.filter((s) => !funcoes.some((f) => f.slug === s));
    if (faltando.length) throw new BadRequestException(`Função inexistente: ${faltando.join(', ')}.`);
    const inativa = funcoes.find((f) => !f.ativo && !jaTinha.includes(f.slug));
    if (inativa) throw new BadRequestException(`A função "${inativa.nome}" está inativa.`);
    if (funcoes.some((f) => ehFuncaoComTudo(f.slug)) && !jaTinha.some(ehFuncaoComTudo)) {
      await this.exigirAdministrador(quemPede, 'Só um Administrador dá a função Administrador.');
    }
    return funcoes;
  }

  private async exigirAdministrador(userId: string, mensagem: string): Promise<void> {
    if (!(await this.permissoes.acesso(userId)).tudo) throw new ForbiddenException(mensagem);
  }

  /** Tirar o Administrador de `id` deixaria alguém ativo com ele? */
  private async exigirOutroAdministrador(id: string): Promise<void> {
    const outros = await this.prisma.usuario.count({
      where: { id: { not: id }, status: 'ATIVO', funcoes: { some: { funcao: { slug: 'administrador' } } } },
    });
    if (outros === 0) {
      throw new ConflictException('Esta é a última pessoa ativa com Administrador — a área ficaria sem ninguém para administrá-la.');
    }
  }
}
