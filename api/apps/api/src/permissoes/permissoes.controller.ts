import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import {
  AjustesPermissaoSchema,
  AtualizarFuncaoSchema,
  CATALOGO_PERMISSOES,
  FuncaoSchema,
  type AjustesPermissao,
  type AtualizarFuncaoValidada,
  type FuncaoValidada,
} from '@cosmmus/shared';
import { CurrentUser } from '../common/auth/current-user.decorator';
import type { UsuarioLogado } from '../common/auth/usuario-logado';
import { ZodPipe } from '../common/zod/zod-validation.pipe';
import { Permite } from './permite.decorator';
import { PermissoesService } from './permissoes.service';

/** Funções e o catálogo de permissões (Configurações › Funções). */
@Controller('funcoes')
export class FuncoesController {
  constructor(private readonly svc: PermissoesService) {}

  /** As funções — também para quem gere usuários (a escolha de funções da pessoa). */
  @Get()
  @Permite('config.funcoes.gerir', 'config.usuarios.gerir')
  listar() {
    return this.svc.funcoes();
  }

  /** O catálogo, para a tela montar as caixas por área. */
  @Get('catalogo')
  @Permite('config.funcoes.gerir', 'config.usuarios.gerir')
  catalogo() {
    return CATALOGO_PERMISSOES;
  }

  @Post()
  @Permite('config.funcoes.gerir')
  criar(@Body(new ZodPipe(FuncaoSchema)) body: FuncaoValidada) {
    return this.svc.criarFuncao(body);
  }

  @Patch(':id')
  @Permite('config.funcoes.gerir')
  atualizar(@Param('id') id: string, @Body(new ZodPipe(AtualizarFuncaoSchema)) body: AtualizarFuncaoValidada) {
    return this.svc.atualizarFuncao(id, body);
  }
}

/** O que uma pessoa pode e os ajustes dela (Usuários › pessoa). */
@Controller('usuarios/:id/permissoes')
@Permite('config.usuarios.gerir')
export class PermissoesUsuarioController {
  constructor(private readonly svc: PermissoesService) {}

  @Get()
  doUsuario(@Param('id') id: string, @CurrentUser() user: UsuarioLogado) {
    return this.svc.doUsuario(id, user.userId);
  }

  @Put('ajustes')
  definirAjustes(
    @Param('id') id: string,
    @Body(new ZodPipe(AjustesPermissaoSchema)) body: AjustesPermissao,
    @CurrentUser() user: UsuarioLogado,
  ) {
    return this.svc.definirAjustes(id, body, user.userId);
  }
}
