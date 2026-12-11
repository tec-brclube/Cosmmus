import { Body, Controller, Delete, ForbiddenException, Get, Headers, HttpCode, Ip, Param, Post, Put } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConfirmacaoFormularioSchema,
  EnviarTesteWhatsappWebSchema,
  SalvarMensagemSchema,
  type ConfirmacaoFormulario,
  type EnviarTesteWhatsappWeb,
  type SalvarMensagem,
} from '@cosmmus/shared';
import { CurrentUser } from '../common/auth/current-user.decorator';
import type { UsuarioLogado } from '../common/auth/usuario-logado';
import { Public } from '../common/auth/public.decorator';
import { ZodPipe } from '../common/zod/zod-validation.pipe';
import { lerOrigens } from '../common/origens';
import { Permite } from '../permissoes/permite.decorator';
import { ConfirmacoesService } from './confirmacoes.service';
import { MensagensService } from './mensagens.service';

@Controller()
export class ConfirmacoesController {
  private readonly origens: Set<string>;

  constructor(
    private readonly svc: ConfirmacoesService,
    private readonly mensagens: MensagensService,
    config: ConfigService,
  ) {
    this.origens = lerOrigens(config.get<string>('API_CORS_ORIGIN'));
  }

  /**
   * Chamado pelo site quando um formulário é concluído. Público, mas só aceita
   * as origens do site (`API_CORS_ORIGIN`) — o resto do freio está no service.
   * Responde 202: a mensagem sai pela fila, em segundos.
   */
  @Public()
  @Post('confirmacoes')
  @HttpCode(202)
  confirmar(
    @Body(new ZodPipe(ConfirmacaoFormularioSchema)) body: ConfirmacaoFormulario,
    @Headers('origin') origem: string | undefined,
    @Ip() ip: string,
  ) {
    if (!origem || !this.origens.has(origem.replace(/\/$/, ''))) {
      throw new ForbiddenException('Origem não permitida.');
    }
    return this.svc.confirmar(body, ip);
  }

  /** A trilha de envios (Configurações › WhatsApp). */
  @Get('confirmacoes/envios')
  @Permite('config.whatsapp')
  painel() {
    return this.svc.painel();
  }

  /** Põe de volta na fila uma confirmação que falhou. */
  @Post('confirmacoes/envios/:id/reenviar')
  @Permite('config.whatsapp')
  @HttpCode(202)
  reenviar(@Param('id') id: string) {
    return this.svc.reenviar(id);
  }

  @Post('confirmacoes/teste')
  @Permite('config.whatsapp')
  @HttpCode(202)
  teste(@Body(new ZodPipe(EnviarTesteWhatsappWebSchema)) body: EnviarTesteWhatsappWeb) {
    return this.svc.enviarTeste(body.telefone, body.tipo);
  }

  /**
   * As mensagens de cada formulário. Quem cuida do WhatsApp também lê: a tela
   * dele mostra a prévia da mensagem de teste.
   */
  @Get('confirmacoes/mensagens')
  @Permite('config.mensagens', 'config.whatsapp')
  listarMensagens() {
    return this.mensagens.listar();
  }

  /** Vale para as próximas confirmações; o que já está na fila sai com o texto antigo. */
  @Put('confirmacoes/mensagens/:tipo')
  @Permite('config.mensagens')
  salvarMensagem(
    @Param('tipo') tipo: string,
    @Body(new ZodPipe(SalvarMensagemSchema)) body: SalvarMensagem,
    @CurrentUser() user: UsuarioLogado,
  ) {
    return this.mensagens.salvar(tipo, body.texto, user.userId);
  }

  /** Volta ao texto padrão. */
  @Delete('confirmacoes/mensagens/:tipo')
  @Permite('config.mensagens')
  restaurarMensagem(@Param('tipo') tipo: string) {
    return this.mensagens.restaurar(tipo);
  }
}
