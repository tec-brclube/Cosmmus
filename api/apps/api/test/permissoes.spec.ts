/**
 * O `PermissoesGuard` decidindo de verdade, com as rotas reais (os decoradores
 * dos controllers) e o Postgres do schema `testes`. O `rotas.spec.ts` garante
 * que toda rota declara uma decisão; este garante que a decisão é cumprida.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Controller, ForbiddenException, Get, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { PermissoesService } from '../src/permissoes/permissoes.service';
import { PermissoesGuard } from '../src/permissoes/permissoes.guard';
import { UsuariosService } from '../src/usuarios/usuarios.service';
import { UsuariosController } from '../src/usuarios/usuarios.controller';
import { FormulariosController } from '../src/formularios/formularios.controller';
import { FuncoesController } from '../src/permissoes/permissoes.controller';
import { WhatsappWebController } from '../src/whatsapp-web/whatsapp-web.controller';
import { ConfirmacoesController } from '../src/confirmacoes/confirmacoes.controller';
import { AuthController } from '../src/auth/auth.controller';
import { HealthController } from '../src/health/health.controller';

const prisma = new PrismaService();
const permissoes = new PermissoesService(prisma);
const guard = new PermissoesGuard(new Reflector(), permissoes);
const usuarios = new UsuariosService(prisma, permissoes, { get: () => 'cosmmus.com' } as never);

/**
 * Uma rota esquecida: sem `@Public`, `@Permite` nem `@SoLogado`. Os decoradores
 * vão como chamadas porque a pasta `test/` não compila com `experimentalDecorators`.
 */
class RotaEsquecidaController {
  algo() {
    return 'nada';
  }
}
Controller('esquecida')(RotaEsquecidaController);
Get()(RotaEsquecidaController.prototype, 'algo', Object.getOwnPropertyDescriptor(RotaEsquecidaController.prototype, 'algo')!);

type Classe = { prototype: object };
/** O contexto que o Nest monta para a rota `classe.metodo` chamada por `userId`. */
function contexto(classe: Classe, metodo: string, userId?: string): ExecutionContext {
  return {
    getHandler: () => (classe.prototype as Record<string, unknown>)[metodo],
    getClass: () => classe,
    switchToHttp: () => ({ getRequest: () => ({ user: userId ? { userId } : undefined }) }),
  } as unknown as ExecutionContext;
}
const pode = (classe: Classe, metodo: string, userId?: string) =>
  guard.canActivate(contexto(classe, metodo, userId)).catch((e: unknown) => {
    if (e instanceof ForbiddenException) return false;
    throw e;
  });

async function pessoa(email: string, funcoes: string[], status: 'ATIVO' | 'PENDENTE' | 'DESATIVADO' = 'ATIVO') {
  const lista = await prisma.funcao.findMany({ where: { slug: { in: funcoes } } });
  const u = await prisma.usuario.create({
    data: { email, nome: email.split('@')[0]!, status, funcoes: { create: lista.map((f) => ({ funcaoId: f.id })) } },
  });
  return u.id;
}

beforeEach(async () => {
  await prisma.usuario.deleteMany();
  await prisma.convite.deleteMany();
  await prisma.funcao.deleteMany({ where: { slug: { notIn: ['administrador', 'formularios'] } } });
  permissoes.invalidar();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('o guard cumpre a decisão de cada rota', () => {
  it('🔒 barra quem não tem a permissão da rota, com a permissão que falta na mensagem', async () => {
    const equipe = await pessoa('equipe@cosmmus.com', ['formularios']);

    await expect(pode(FormulariosController, 'listar', equipe)).resolves.toBe(true);
    await expect(pode(FormulariosController, 'exportar', equipe)).resolves.toBe(true);
    await expect(pode(UsuariosController, 'listar', equipe)).resolves.toBe(false);
    await expect(guard.canActivate(contexto(UsuariosController, 'aprovar', equipe))).rejects.toThrow(/Sem permissão: Gerir usuários/);
  });

  it('a permissão no controller vale para todas as rotas dele', async () => {
    const equipe = await pessoa('equipe@cosmmus.com', ['formularios']);
    const atendimento = await permissoes.criarFuncao({ nome: 'Atendimento', descricao: '', permissoes: ['config.whatsapp'] });
    const zap = await pessoa('zap@cosmmus.com', [atendimento.slug]);

    for (const metodo of ['estado', 'conectar', 'desconectar']) {
      await expect(pode(WhatsappWebController, metodo, equipe)).resolves.toBe(false);
      await expect(pode(WhatsappWebController, metodo, zap)).resolves.toBe(true);
    }
  });

  it('rota com várias permissões aceita qualquer uma delas', async () => {
    const gestao = await permissoes.criarFuncao({ nome: 'Gestão', descricao: '', permissoes: ['config.usuarios.gerir'] });
    const gestora = await pessoa('gestora@cosmmus.com', [gestao.slug]);
    const equipe = await pessoa('equipe@cosmmus.com', ['formularios']);

    // A tela de usuários precisa da lista de funções para aprovar alguém.
    await expect(pode(FuncoesController, 'listar', gestora)).resolves.toBe(true);
    await expect(pode(FuncoesController, 'criar', gestora)).resolves.toBe(false);
    await expect(pode(FuncoesController, 'listar', equipe)).resolves.toBe(false);
  });

  it('mensagens: quem cuida do WhatsApp lê (para a prévia), mas só quem tem config.mensagens edita', async () => {
    const zapF = await permissoes.criarFuncao({ nome: 'Atendimento', descricao: '', permissoes: ['config.whatsapp'] });
    const textoF = await permissoes.criarFuncao({ nome: 'Comunicação', descricao: '', permissoes: ['config.mensagens'] });
    const zap = await pessoa('zap@cosmmus.com', [zapF.slug]);
    const redatora = await pessoa('texto@cosmmus.com', [textoF.slug]);
    const equipe = await pessoa('equipe@cosmmus.com', ['formularios']);

    await expect(pode(ConfirmacoesController, 'listarMensagens', zap)).resolves.toBe(true);
    await expect(pode(ConfirmacoesController, 'salvarMensagem', zap)).resolves.toBe(false);
    await expect(pode(ConfirmacoesController, 'restaurarMensagem', zap)).resolves.toBe(false);
    for (const metodo of ['listarMensagens', 'salvarMensagem', 'restaurarMensagem']) {
      await expect(pode(ConfirmacoesController, metodo, redatora)).resolves.toBe(true);
      await expect(pode(ConfirmacoesController, metodo, equipe)).resolves.toBe(false);
    }
    // Editar texto não dá acesso ao celular.
    await expect(pode(WhatsappWebController, 'conectar', redatora)).resolves.toBe(false);
  });

  it('Administrador passa em tudo', async () => {
    const chefe = await pessoa('chefe@cosmmus.com', ['administrador']);
    for (const [classe, metodo] of [
      [UsuariosController, 'aprovar'],
      [FuncoesController, 'criar'],
      [WhatsappWebController, 'conectar'],
      [FormulariosController, 'exportar'],
    ] as const) {
      await expect(pode(classe, metodo, chefe)).resolves.toBe(true);
    }
  });

  it('🔒 quem não está ATIVO não passa — nem com token válido, nem sendo Administrador', async () => {
    const pendente = await pessoa('pendente@cosmmus.com', ['formularios'], 'PENDENTE');
    const desativado = await pessoa('ex@cosmmus.com', ['administrador'], 'DESATIVADO');

    for (const id of [pendente, desativado]) {
      await expect(pode(FormulariosController, 'listar', id)).resolves.toBe(false);
      await expect(pode(AuthController, 'me', id)).resolves.toBe(false);
    }
  });

  it('@SoLogado: qualquer pessoa ativa, mesmo sem função', async () => {
    const semFuncao = await pessoa('nova@cosmmus.com', []);

    await expect(pode(AuthController, 'me', semFuncao)).resolves.toBe(true);
    await expect(pode(FormulariosController, 'listar', semFuncao)).resolves.toBe(false);
  });

  it('@Public passa sem ninguém logado; o resto exige alguém', async () => {
    await expect(pode(HealthController, 'check')).resolves.toBe(true);
    await expect(pode(FormulariosController, 'salvar')).resolves.toBe(true);
    await expect(pode(AuthController, 'me')).resolves.toBe(false);
    await expect(pode(FormulariosController, 'listar')).resolves.toBe(false);
  });

  it('🔒 rota sem decisão é recusada até para o Administrador', async () => {
    const chefe = await pessoa('chefe@cosmmus.com', ['administrador']);
    await expect(guard.canActivate(contexto(RotaEsquecidaController, 'algo', chefe))).rejects.toThrow(/sem decisão/);
  });
});

describe('mudanças valem na hora (o cache é limpo)', () => {
  it('permissão nova na função vale na próxima chamada', async () => {
    const atendimento = await permissoes.criarFuncao({ nome: 'Atendimento', descricao: '', permissoes: [] });
    const ana = await pessoa('ana@cosmmus.com', [atendimento.slug]);
    await expect(pode(FormulariosController, 'listar', ana)).resolves.toBe(false); // já no cache

    await permissoes.atualizarFuncao(atendimento.id, { permissoes: ['formularios.ver'] });

    await expect(pode(FormulariosController, 'listar', ana)).resolves.toBe(true);
  });

  it('trocar as funções da pessoa e os ajustes valem na próxima chamada', async () => {
    const chefe = await pessoa('chefe@cosmmus.com', ['administrador']);
    const ana = await pessoa('ana@cosmmus.com', ['formularios']);
    await expect(pode(FormulariosController, 'exportar', ana)).resolves.toBe(true);

    await permissoes.definirAjustes(ana, { ajustes: [{ permissao: 'formularios.exportar', tipo: 'RETIRADA' }] }, chefe);
    await expect(pode(FormulariosController, 'exportar', ana)).resolves.toBe(false);

    await permissoes.definirAjustes(ana, { ajustes: [{ permissao: 'config.whatsapp', tipo: 'CONCEDIDA' }] }, chefe);
    await expect(pode(WhatsappWebController, 'estado', ana)).resolves.toBe(true);
    await expect(pode(FormulariosController, 'exportar', ana)).resolves.toBe(true);

    await usuarios.definirFuncoes(ana, { funcoesSlug: [] }, chefe);
    await expect(pode(FormulariosController, 'listar', ana)).resolves.toBe(false);
    // O ajuste é da pessoa, não da função: continua valendo sem função nenhuma.
    await expect(pode(WhatsappWebController, 'estado', ana)).resolves.toBe(true);
  });

  it('desativar barra na hora, mesmo com o token de 15 min ainda válido', async () => {
    const chefe = await pessoa('chefe@cosmmus.com', ['administrador']);
    const ana = await pessoa('ana@cosmmus.com', ['formularios']);
    await expect(pode(FormulariosController, 'listar', ana)).resolves.toBe(true);

    await usuarios.desativar(ana, chefe);

    await expect(pode(FormulariosController, 'listar', ana)).resolves.toBe(false);
  });
});

describe('funções', () => {
  it('cria com slug próprio, sem acento; nome repetido (mesmo com outro acento ou caixa) é recusado', async () => {
    const f = await permissoes.criarFuncao({ nome: 'Atendimento Comercial', descricao: '', permissoes: ['formularios.ver'] });
    expect(f.slug).toBe('atendimento-comercial');
    await expect(permissoes.criarFuncao({ nome: 'ATENDIMENTO COMERCIAL', descricao: '', permissoes: [] })).rejects.toThrow(/Já existe/);
  });

  it('renomear para o nome de outra é recusado; o slug não muda ao renomear', async () => {
    const a = await permissoes.criarFuncao({ nome: 'Comercial', descricao: '', permissoes: [] });
    await expect(permissoes.atualizarFuncao(a.id, { nome: 'Formulários' })).rejects.toThrow(/Já existe/);
    const renomeada = await permissoes.atualizarFuncao(a.id, { nome: 'Vendas' });
    expect(renomeada).toMatchObject({ nome: 'Vendas', slug: 'comercial' });
  });
});
