import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Permite } from '../permissoes/permite.decorator';
import { WhatsappWebService } from './whatsapp-web.service';

/**
 * Conexão do número do celular por QR code (Configurações › WhatsApp):
 * conectar é entregar ao serviço a conta de WhatsApp da Cosmmus.
 */
@Controller('whatsapp-web')
@Permite('config.whatsapp')
export class WhatsappWebController {
  constructor(private readonly svc: WhatsappWebService) {}

  @Get()
  estado() {
    return this.svc.estado();
  }

  @Post('conectar')
  @HttpCode(200)
  conectar() {
    return this.svc.conectar();
  }

  @Post('desconectar')
  @HttpCode(200)
  desconectar() {
    return this.svc.desconectar();
  }
}
