import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  PERMISSOES,
  ehFuncaoComTudo,
  ehPermissao,
  type AjustesPermissao,
  type AtualizarFuncaoValidada,
  type Funcao,
  type FuncaoValidada,
  type Permissao,
  type PermissoesDoUsuario,
  type TipoAjustePermissao,
} from '@cosmmus/shared';
import { PrismaService } from '../common/prisma/prisma.service';

/** Quanto o cache vale sem ser limpo — a rede de segurança; a mudança pela tela limpa na hora. */
const CACHE_MS = 60_000;

/** O que a pessoa pode: tudo (Administrador) ou um conjunto. Quem não está ATIVO não pode nada. */
export type Acesso = { ativo: boolean; tudo: boolean; permissoes: ReadonlySet<Permissao> };

type FuncaoDaConta = { slug: string; ativo: boolean; permissoes: string[] };

/**
 * A conta de sempre (a do ERP): funções ativas + concedidas − retiradas;
 * Administrador tem tudo. Pura, para os testes.
 */
export function resolverAcesso(
  status: string,
  funcoes: FuncaoDaConta[],
  ajustes: { permissao: string; tipo: TipoAjustePermissao }[],
): Acesso {
  if (status !== 'ATIVO') return { ativo: false, tudo: false, permissoes: new Set() };
  if (funcoes.some((f) => f.ativo && ehFuncaoComTudo(f.slug))) return { ativo: true, tudo: true, permissoes: new Set(PERMISSOES) };
  const set = new Set<Permissao>();
  for (const f of funcoes) if (f.ativo) for (const p of f.permissoes) if (ehPermissao(p)) set.add(p);
  for (const a of ajustes) {
    if (!ehPermissao(a.permissao)) continue;
    if (a.tipo === 'CONCEDIDA') set.add(a.permissao);
    else set.delete(a.permissao);
  }
  return { ativo: true, tudo: false, permissoes: set };
}

/** "Analista de propostas" → "analista-de-propostas". */
export function slugDe(nome: string): string {
  return (
    nome
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'funcao'
  );
}

/** O cache por pessoa — um só no processo (a API roda num processo só). */
const cache = new Map<string, { acesso: Acesso; ate: number }>();

/**
 * **Permissões por função** (docs/PERMISSOES.md do ERP). Resolve o que cada
 * pessoa pode e cuida das funções e dos ajustes por pessoa.
 *
 * As permissões vêm do banco, não do token: tirar uma vale na hora — e
 * desativar a pessoa também, porque quem não está ATIVO não pode nada.
 */
@Injectable()
export class PermissoesService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Resolver ─────────────────────────────────────────────────────────────

  async acesso(userId: string): Promise<Acesso> {
    const guardado = cache.get(userId);
    if (guardado && guardado.ate > Date.now()) return guardado.acesso;
    const u = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: {
        status: true,
        funcoes: { select: { funcao: { select: { slug: true, ativo: true, permissoes: true } } } },
        ajustesPermissao: { select: { permissao: true, tipo: true } },
      },
    });
    const acesso = u ? resolverAcesso(u.status, u.funcoes.map((f) => f.funcao), u.ajustesPermissao) : resolverAcesso('', [], []);
    cache.set(userId, { acesso, ate: Date.now() + CACHE_MS });
    return acesso;
  }

  async pode(userId: string, ...chaves: Permissao[]): Promise<boolean> {
    const a = await this.acesso(userId);
    return a.ativo && (a.tudo || chaves.some((c) => a.permissoes.has(c)));
  }

  async ativo(userId: string): Promise<boolean> {
    return (await this.acesso(userId)).ativo;
  }

  /** A lista para a tela (`/auth/me`). */
  async lista(userId: string): Promise<Permissao[]> {
    const a = await this.acesso(userId);
    return PERMISSOES.filter((p) => a.permissoes.has(p));
  }

  /** Esquece tudo o que foi resolvido — chamado a cada mudança de função, ajuste, atribuição ou status. */
  invalidar(): void {
    cache.clear();
  }

  // ── Funções ──────────────────────────────────────────────────────────────

  async funcoes(): Promise<Funcao[]> {
    const linhas = await this.prisma.funcao.findMany({
      orderBy: [{ ativo: 'desc' }, { nome: 'asc' }],
      select: {
        id: true,
        slug: true,
        nome: true,
        descricao: true,
        ativo: true,
        permissoes: true,
        _count: { select: { usuarios: { where: { usuario: { status: 'ATIVO' } } } } },
      },
    });
    return linhas
      .map((f) => {
        const sistema = ehFuncaoComTudo(f.slug);
        return {
          id: f.id,
          slug: f.slug,
          nome: f.nome,
          descricao: f.descricao,
          ativo: f.ativo,
          sistema,
          permissoes: sistema ? [...PERMISSOES] : PERMISSOES.filter((p) => f.permissoes.includes(p)),
          pessoas: f._count.usuarios,
        };
      })
      .sort((a, b) => Number(b.sistema) - Number(a.sistema));
  }

  async criarFuncao(dto: FuncaoValidada): Promise<Funcao> {
    await this.exigirNomeLivre(dto.nome);
    const base = slugDe(dto.nome);
    let slug = base;
    for (let i = 2; ehFuncaoComTudo(slug) || (await this.prisma.funcao.findUnique({ where: { slug } })); i++) slug = `${base}-${i}`;
    const f = await this.prisma.funcao.create({
      data: { slug, nome: dto.nome, descricao: dto.descricao || null, permissoes: dto.permissoes },
    });
    this.invalidar();
    return (await this.funcoes()).find((x) => x.id === f.id)!;
  }

  async atualizarFuncao(id: string, dto: AtualizarFuncaoValidada): Promise<Funcao> {
    const atual = await this.prisma.funcao.findUnique({ where: { id } });
    if (!atual) throw new NotFoundException('Função não encontrada.');
    if (ehFuncaoComTudo(atual.slug)) throw new ForbiddenException(`"${atual.nome}" tem todas as permissões e não se edita.`);
    if (dto.nome && dto.nome !== atual.nome) await this.exigirNomeLivre(dto.nome, id);
    await this.prisma.funcao.update({
      where: { id },
      data: {
        ...(dto.nome !== undefined ? { nome: dto.nome } : {}),
        ...(dto.descricao !== undefined ? { descricao: dto.descricao || null } : {}),
        ...(dto.permissoes !== undefined ? { permissoes: dto.permissoes } : {}),
        ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
      },
    });
    this.invalidar();
    return (await this.funcoes()).find((x) => x.id === id)!;
  }

  private async exigirNomeLivre(nome: string, exceto?: string) {
    const outra = await this.prisma.funcao.findFirst({
      where: { nome: { equals: nome, mode: 'insensitive' }, ...(exceto ? { id: { not: exceto } } : {}) },
      select: { id: true },
    });
    if (outra) throw new ConflictException(`Já existe uma função "${nome}".`);
  }

  // ── Por pessoa ───────────────────────────────────────────────────────────

  async doUsuario(usuarioId: string, quemPede: string): Promise<PermissoesDoUsuario> {
    const u = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        status: true,
        funcoes: { select: { funcao: { select: { slug: true, nome: true, ativo: true, permissoes: true } } } },
        ajustesPermissao: { select: { permissao: true, tipo: true } },
      },
    });
    if (!u) throw new NotFoundException('Usuário não encontrado.');
    const funcoes = u.funcoes.map((f) => f.funcao);
    // A conta como se estivesse ativa: a tela mostra o que a pessoa vai poder ao ser aprovada ou reativada.
    const acesso = resolverAcesso('ATIVO', funcoes, u.ajustesPermissao);
    return {
      tudo: acesso.tudo,
      funcoes: funcoes.map((f) => ({ slug: f.slug, nome: f.nome, ativo: f.ativo })),
      ajustes: u.ajustesPermissao.filter((a) => ehPermissao(a.permissao)) as PermissoesDoUsuario['ajustes'],
      efetivas: PERMISSOES.map((permissao) => ({
        permissao,
        pode: acesso.permissoes.has(permissao),
        dasFuncoes: funcoes.filter((f) => f.ativo && (ehFuncaoComTudo(f.slug) || f.permissoes.includes(permissao))).map((f) => f.nome),
      })),
      podeAjustar: !acesso.tudo && usuarioId !== quemPede,
    };
  }

  /** Substitui os ajustes da pessoa. Ninguém mexe nos próprios; quem tem tudo não tem ajuste. */
  async definirAjustes(usuarioId: string, dto: AjustesPermissao, quemPede: string): Promise<PermissoesDoUsuario> {
    if (usuarioId === quemPede) throw new ForbiddenException('Ninguém ajusta as próprias permissões — peça a outro administrador.');
    const atual = await this.doUsuario(usuarioId, quemPede);
    if (atual.tudo) throw new BadRequestException('O Administrador tem todas as permissões — não há o que ajustar.');
    await this.prisma.$transaction(async (tx) => {
      await tx.usuarioPermissaoAjuste.deleteMany({ where: { usuarioId } });
      if (dto.ajustes.length) {
        await tx.usuarioPermissaoAjuste.createMany({
          data: dto.ajustes.map((a) => ({ usuarioId, permissao: a.permissao, tipo: a.tipo, criadoPorId: quemPede })),
        });
      }
    });
    this.invalidar();
    return this.doUsuario(usuarioId, quemPede);
  }
}
