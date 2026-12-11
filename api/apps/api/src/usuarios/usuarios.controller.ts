import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import {
  AprovarUsuarioSchema,
  CriarConviteSchema,
  DefinirFuncoesSchema,
  type AprovarUsuario,
  type CriarConvite,
  type DefinirFuncoes,
} from '@cosmmus/shared';
import { CurrentUser } from '../common/auth/current-user.decorator';
import type { UsuarioLogado } from '../common/auth/usuario-logado';
import { ZodPipe } from '../common/zod/zod-validation.pipe';
import { Permite } from '../permissoes/permite.decorator';
import { UsuariosService } from './usuarios.service';

/** Quem entra na área administrativa: aprovar, desativar, funções e convites. */
@Controller('usuarios')
@Permite('config.usuarios.gerir')
export class UsuariosController {
  constructor(private readonly svc: UsuariosService) {}

  @Get()
  listar() {
    return this.svc.listar();
  }

  // ⚠️ Rotas de convite ANTES de `:id` — senão `GET /usuarios/convites` cai em `porId('convites')`.
  @Get('convites')
  listarConvites() {
    return this.svc.listarConvites();
  }

  @Post('convites')
  criarConvite(@Body(new ZodPipe(CriarConviteSchema)) body: CriarConvite, @CurrentUser() user: UsuarioLogado) {
    return this.svc.criarConvite(body, user.userId);
  }

  @Delete('convites/:conviteId')
  cancelarConvite(@Param('conviteId') conviteId: string) {
    return this.svc.cancelarConvite(conviteId);
  }

  @Get(':id')
  porId(@Param('id') id: string) {
    return this.svc.porId(id);
  }

  @Post(':id/aprovar')
  @HttpCode(200)
  aprovar(@Param('id') id: string, @Body(new ZodPipe(AprovarUsuarioSchema)) body: AprovarUsuario, @CurrentUser() user: UsuarioLogado) {
    return this.svc.aprovar(id, body, user.userId);
  }

  @Post(':id/desativar')
  @HttpCode(200)
  desativar(@Param('id') id: string, @CurrentUser() user: UsuarioLogado) {
    return this.svc.desativar(id, user.userId);
  }

  @Post(':id/reativar')
  @HttpCode(200)
  reativar(@Param('id') id: string, @CurrentUser() user: UsuarioLogado) {
    return this.svc.reativar(id, user.userId);
  }

  @Put(':id/funcoes')
  definirFuncoes(@Param('id') id: string, @Body(new ZodPipe(DefinirFuncoesSchema)) body: DefinirFuncoes, @CurrentUser() user: UsuarioLogado) {
    return this.svc.definirFuncoes(id, body, user.userId);
  }
}
