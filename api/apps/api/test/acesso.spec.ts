/**
 * Login, aprovação e permissões contra o Postgres (schema `testes`). O Google
 * fica de fora: o teste entrega ao `AuthService` o perfil que o Google teria
 * devolvido.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { AuthService } from '../src/auth/auth.service';
import { PermissoesService } from '../src/permissoes/permissoes.service';
import { UsuariosService } from '../src/usuarios/usuarios.service';
import type { GoogleProfilePayload } from '../src/auth/auth.types';

const env: Record<string, string> = {
  ACESSO_DOMINIO: 'cosmmus.com',
  ACESSO_ADMINISTRADORES_INICIAIS: 'chefe@cosmmus.com, vice@cosmmus.com',
};
const config = { get: (k: string) => env[k], getOrThrow: (k: string) => env[k] } as never;
const prisma = new PrismaService();
const permissoes = new PermissoesService(prisma);
const jwt = new JwtService({ secret: 'segredo-de-teste' });
const auth = new AuthService(prisma, jwt, config, permissoes);
const usuarios = new UsuariosService(prisma, permissoes, config);

const perfil = (email: string, extra: Partial<GoogleProfilePayload> = {}): GoogleProfilePayload => ({
  googleId: `g-${email}`,
  email,
  nome: email.split('@')[0]!,
  dominioGoogle: email.split('@')[1],
  ...extra,
});
const entrar = (email: string, extra?: Partial<GoogleProfilePayload>) => auth.loginComGoogle(perfil(email, extra), {});
const idDe = async (email: string) => (await prisma.usuario.findUniqueOrThrow({ where: { email } })).id;

beforeEach(async () => {
  await prisma.usuario.deleteMany();
  await prisma.convite.deleteMany();
  await prisma.funcao.deleteMany({ where: { slug: { notIn: ['administrador', 'formularios'] } } });
  permissoes.invalidar();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('login com o Google', () => {
  it('fora do domínio ou fora do Workspace: recusado e nem vira pendente', async () => {
    await expect(entrar('ana@gmail.com')).rejects.toThrow(/Só contas @cosmmus.com/);
    await expect(entrar('ana@cosmmus.com', { dominioGoogle: undefined })).rejects.toThrow(/Workspace/);
    expect(await prisma.usuario.count()).toBe(0);
  });

  it('primeiro acesso do domínio: fica pendente, sem token, até aprovarem', async () => {
    await expect(entrar('ana@cosmmus.com')).rejects.toThrow(/aguardando a aprovação/);
    expect((await prisma.usuario.findUniqueOrThrow({ where: { email: 'ana@cosmmus.com' } })).status).toBe('PENDENTE');
    // Tentar de novo dá a mesma frase.
    await expect(entrar('ana@cosmmus.com')).rejects.toThrow(/aguardando a aprovação/);
  });

  it('administrador inicial: só enquanto ninguém é Administrador', async () => {
    const tokens = await entrar('chefe@cosmmus.com');
    expect(tokens.accessToken).toBeTruthy();
    const me = await auth.me(await idDe('chefe@cosmmus.com'));
    expect(me).toMatchObject({ administrador: true, funcoes: [{ slug: 'administrador', nome: 'Administrador' }] });
    expect(me.permissoes).toContain('config.usuarios.gerir');
    // O segundo da lista já encontra um Administrador: pede acesso como todo mundo.
    await expect(entrar('vice@cosmmus.com')).rejects.toThrow(/aguardando/);
  });

  it('pendente que está na lista vira Administrador se ainda não há nenhum', async () => {
    env.ACESSO_ADMINISTRADORES_INICIAIS = '';
    const sem = new AuthService(prisma, jwt, config, permissoes);
    await expect(sem.loginComGoogle(perfil('chefe@cosmmus.com'), {})).rejects.toThrow(/aguardando/);
    env.ACESSO_ADMINISTRADORES_INICIAIS = 'chefe@cosmmus.com, vice@cosmmus.com';
    await expect(entrar('chefe@cosmmus.com')).resolves.toHaveProperty('accessToken');
  });

  it('convite: entra ativo com as funções do convite', async () => {
    await entrar('chefe@cosmmus.com');
    const chefe = await idDe('chefe@cosmmus.com');
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, chefe);
    await entrar('bia@cosmmus.com');
    const me = await auth.me(await idDe('bia@cosmmus.com'));
    expect(me.permissoes.sort()).toEqual(['formularios.exportar', 'formularios.ver']);
    expect(await usuarios.listarConvites()).toEqual([]);
  });

  it('refresh gira o token; desativar derruba a sessão na hora', async () => {
    await entrar('chefe@cosmmus.com');
    const chefe = await idDe('chefe@cosmmus.com');
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, chefe);
    const t1 = await entrar('bia@cosmmus.com');
    const t2 = await auth.refresh(t1.refreshToken, {});
    await expect(auth.refresh(t1.refreshToken, {})).rejects.toBeInstanceOf(UnauthorizedException);

    const bia = await idDe('bia@cosmmus.com');
    expect(await permissoes.pode(bia, 'formularios.ver')).toBe(true);
    await usuarios.desativar(bia, chefe);
    expect(await permissoes.pode(bia, 'formularios.ver')).toBe(false);
    await expect(auth.refresh(t2.refreshToken, {})).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(entrar('bia@cosmmus.com')).rejects.toThrow(/desativado/);
    await expect(auth.me(bia)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('usuários', () => {
  async function cenario() {
    await entrar('chefe@cosmmus.com');
    await expect(entrar('ana@cosmmus.com')).rejects.toThrow();
    return { chefe: await idDe('chefe@cosmmus.com'), ana: await idDe('ana@cosmmus.com') };
  }

  it('aprovar exige função e só vale para pendente', async () => {
    const { chefe, ana } = await cenario();
    await expect(usuarios.aprovar(ana, { funcoesSlug: ['nao-existe'] }, chefe)).rejects.toBeInstanceOf(BadRequestException);
    const u = await usuarios.aprovar(ana, { funcoesSlug: ['formularios'] }, chefe);
    expect(u).toMatchObject({ status: 'ATIVO', funcoes: [{ slug: 'formularios' }] });
    await expect(usuarios.aprovar(ana, { funcoesSlug: ['formularios'] }, chefe)).rejects.toBeInstanceOf(ConflictException);
    await expect(entrar('ana@cosmmus.com')).resolves.toHaveProperty('accessToken');
  });

  it('quem gere usuários sem ser Administrador não dá Administrador (nem a si)', async () => {
    const { chefe, ana } = await cenario();
    const gestora = await permissoes.criarFuncao({ nome: 'Gestão de pessoas', descricao: '', permissoes: ['config.usuarios.gerir'] });
    await usuarios.aprovar(ana, { funcoesSlug: [gestora.slug] }, chefe);
    await expect(entrar('beto@cosmmus.com')).rejects.toThrow();
    const beto = await idDe('beto@cosmmus.com');
    await expect(usuarios.aprovar(beto, { funcoesSlug: ['administrador'] }, ana)).rejects.toThrow(/Só um Administrador/);
    await expect(usuarios.definirFuncoes(ana, { funcoesSlug: ['administrador'] }, ana)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(usuarios.desativar(chefe, ana)).rejects.toThrow(/Só um Administrador desativa/);
    await expect(usuarios.aprovar(beto, { funcoesSlug: ['formularios'] }, ana)).resolves.toMatchObject({ status: 'ATIVO' });
  });

  it('ninguém desativa a si mesmo nem ajusta as próprias permissões', async () => {
    const { chefe, ana } = await cenario();
    await expect(usuarios.desativar(chefe, chefe)).rejects.toBeInstanceOf(BadRequestException);
    await expect(permissoes.definirAjustes(chefe, { ajustes: [] }, chefe)).rejects.toBeInstanceOf(ForbiddenException);
    await usuarios.aprovar(ana, { funcoesSlug: ['formularios'] }, chefe);
    const p = await permissoes.definirAjustes(ana, { ajustes: [{ permissao: 'formularios.exportar', tipo: 'RETIRADA' }] }, chefe);
    expect(p.efetivas.filter((e) => e.pode).map((e) => e.permissao)).toEqual(['formularios.ver']);
    expect(await permissoes.pode(ana, 'formularios.exportar')).toBe(false);
  });

  it('função inativa deixa de dar permissão; Administrador não se edita', async () => {
    const { chefe, ana } = await cenario();
    await usuarios.aprovar(ana, { funcoesSlug: ['formularios'] }, chefe);
    const formularios = (await permissoes.funcoes()).find((f) => f.slug === 'formularios')!;
    await permissoes.atualizarFuncao(formularios.id, { ativo: false });
    expect(await permissoes.pode(ana, 'formularios.ver')).toBe(false);
    await permissoes.atualizarFuncao(formularios.id, { ativo: true });
    const admin = (await permissoes.funcoes()).find((f) => f.sistema)!;
    await expect(permissoes.atualizarFuncao(admin.id, { permissoes: [] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(permissoes.criarFuncao({ nome: 'formulários', descricao: '', permissoes: [] })).rejects.toBeInstanceOf(ConflictException);
  });

  it('convite: só do domínio, e não para quem já tem acesso', async () => {
    const { chefe } = await cenario();
    await expect(usuarios.criarConvite({ email: 'x@gmail.com', funcoesSlug: ['formularios'] }, chefe)).rejects.toThrow(/@cosmmus.com/);
    await expect(usuarios.criarConvite({ email: 'ana@cosmmus.com', funcoesSlug: ['formularios'] }, chefe)).rejects.toThrow(/já pediu acesso/);
    const c = await usuarios.criarConvite({ email: 'novo@cosmmus.com', funcoesSlug: ['formularios'] }, chefe);
    await expect(usuarios.criarConvite({ email: 'novo@cosmmus.com', funcoesSlug: ['formularios'] }, chefe)).rejects.toThrow(/em aberto/);
    await usuarios.cancelarConvite(c.id);
    await expect(entrar('novo@cosmmus.com')).rejects.toThrow(/aguardando/);
  });
});

describe('convite (o que o ERP testa)', () => {
  async function chefe() {
    await entrar('chefe@cosmmus.com');
    return idDe('chefe@cosmmus.com');
  }

  it('convite com várias funções: todas aplicadas já no primeiro acesso', async () => {
    const c = await chefe();
    const zap = await permissoes.criarFuncao({ nome: 'Atendimento', descricao: '', permissoes: ['config.whatsapp'] });
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios', zap.slug] }, c);

    await entrar('bia@cosmmus.com');

    const me = await auth.me(await idDe('bia@cosmmus.com'));
    expect(me.funcoes.map((f) => f.slug).sort()).toEqual([zap.slug, 'formularios'].sort());
    expect(me.permissoes.sort()).toEqual(['config.whatsapp', 'formularios.exportar', 'formularios.ver']);
    expect(me.administrador).toBe(false);
  });

  it('recusa convite com função inexistente ou inativa', async () => {
    const c = await chefe();
    await expect(usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['nao-existe'] }, c)).rejects.toThrow(/inexistente/);
    const parada = await permissoes.criarFuncao({ nome: 'Parada', descricao: '', permissoes: ['formularios.ver'] });
    await permissoes.atualizarFuncao(parada.id, { ativo: false });
    await expect(usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: [parada.slug] }, c)).rejects.toThrow(/inativa/);
    expect(await prisma.convite.count()).toBe(0);
  });

  it('só um Administrador convida alguém como Administrador', async () => {
    const c = await chefe();
    const gestao = await permissoes.criarFuncao({ nome: 'Gestão', descricao: '', permissoes: ['config.usuarios.gerir'] });
    await usuarios.criarConvite({ email: 'gil@cosmmus.com', funcoesSlug: [gestao.slug] }, c);
    await entrar('gil@cosmmus.com');
    const gil = await idDe('gil@cosmmus.com');

    await expect(usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['administrador'] }, gil)).rejects.toThrow(
      /Só um Administrador/,
    );
    await expect(usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['administrador'] }, c)).resolves.toBeTruthy();
  });

  it('convite vencido não vale: a pessoa pede acesso como todo mundo, e dá para convidar de novo', async () => {
    const c = await chefe();
    const convite = await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, c);
    await prisma.convite.update({ where: { id: convite.id }, data: { expiraEm: new Date(Date.now() - 1000) } });

    expect(await usuarios.listarConvites()).toEqual([]);
    await expect(entrar('bia@cosmmus.com')).rejects.toThrow(/aguardando/);
    expect((await prisma.convite.findUniqueOrThrow({ where: { id: convite.id } })).aceitoEm).toBeNull();
  });

  it('convite aceito é consumido e não se cancela depois', async () => {
    const c = await chefe();
    const convite = await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, c);
    await entrar('bia@cosmmus.com');

    expect((await prisma.convite.findUniqueOrThrow({ where: { id: convite.id } })).aceitoEm).not.toBeNull();
    await expect(usuarios.cancelarConvite(convite.id)).rejects.toThrow(/já foi usado/);
  });

  it('a função apagada depois do convite não impede a entrada, só não é dada', async () => {
    const c = await chefe();
    const temp = await permissoes.criarFuncao({ nome: 'Temporária', descricao: '', permissoes: ['config.whatsapp'] });
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios', temp.slug] }, c);
    await prisma.funcao.delete({ where: { id: temp.id } });

    await entrar('bia@cosmmus.com');

    const me = await auth.me(await idDe('bia@cosmmus.com'));
    expect(me.funcoes.map((f) => f.slug)).toEqual(['formularios']);
    expect(me.permissoes).not.toContain('config.whatsapp');
  });
});

describe('desativar (o que o ERP testa)', () => {
  it('a segunda trava do refresh: token que escapou da revogação é recusado', async () => {
    await entrar('chefe@cosmmus.com');
    const chefe = await idDe('chefe@cosmmus.com');
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, chefe);
    const t = await entrar('bia@cosmmus.com');
    const bia = await idDe('bia@cosmmus.com');
    // Desativada sem passar pelo `desativar` — o refresh dela continua sem revogar.
    await prisma.usuario.update({ where: { id: bia }, data: { status: 'DESATIVADO' } });
    expect(await prisma.refreshToken.count({ where: { usuarioId: bia, revogadoEm: null } })).toBe(1);

    await expect(auth.refresh(t.refreshToken, {})).rejects.toThrow(/desativado/);
  });

  it('desativar revoga todas as sessões da pessoa, não só a última', async () => {
    await entrar('chefe@cosmmus.com');
    const chefe = await idDe('chefe@cosmmus.com');
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, chefe);
    const celular = await entrar('bia@cosmmus.com');
    const computador = await auth.emitirTokens(await idDe('bia@cosmmus.com'), {});

    await usuarios.desativar(await idDe('bia@cosmmus.com'), chefe);

    await expect(auth.refresh(celular.refreshToken, {})).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(auth.refresh(computador.refreshToken, {})).rejects.toBeInstanceOf(UnauthorizedException);
    expect(await prisma.refreshToken.count({ where: { revogadoEm: null } })).toBe(1); // só a do chefe
  });

  it('reativar devolve o acesso com as mesmas funções; a pessoa entra de novo', async () => {
    await entrar('chefe@cosmmus.com');
    const chefe = await idDe('chefe@cosmmus.com');
    await usuarios.criarConvite({ email: 'bia@cosmmus.com', funcoesSlug: ['formularios'] }, chefe);
    await entrar('bia@cosmmus.com');
    const bia = await idDe('bia@cosmmus.com');
    await usuarios.desativar(bia, chefe);
    await expect(usuarios.desativar(bia, chefe)).rejects.toBeInstanceOf(ConflictException);

    await usuarios.reativar(bia, chefe);

    await expect(entrar('bia@cosmmus.com')).resolves.toHaveProperty('accessToken');
    expect(await permissoes.pode(bia, 'formularios.ver')).toBe(true);
    await expect(usuarios.reativar(bia, chefe)).rejects.toBeInstanceOf(ConflictException);
  });

  it('aprovar ou mudar funções para uma função inativa é recusado', async () => {
    await entrar('chefe@cosmmus.com');
    const chefe = await idDe('chefe@cosmmus.com');
    await expect(entrar('ana@cosmmus.com')).rejects.toThrow();
    const ana = await idDe('ana@cosmmus.com');
    const parada = await permissoes.criarFuncao({ nome: 'Parada', descricao: '', permissoes: ['formularios.ver'] });
    await permissoes.atualizarFuncao(parada.id, { ativo: false });

    await expect(usuarios.aprovar(ana, { funcoesSlug: [parada.slug] }, chefe)).rejects.toThrow(/inativa/);
    await usuarios.aprovar(ana, { funcoesSlug: ['formularios'] }, chefe);
    await expect(usuarios.definirFuncoes(ana, { funcoesSlug: ['formularios', parada.slug] }, chefe)).rejects.toThrow(/inativa/);
  });
});
