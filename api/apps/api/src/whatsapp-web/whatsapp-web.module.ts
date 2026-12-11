import { Module } from '@nestjs/common';
import { WhatsappWebController } from './whatsapp-web.controller';
import { WhatsappWebService } from './whatsapp-web.service';

/**
 * Canal WhatsApp Web — o número do celular conectado por QR. Prisma e crypto
 * vêm de módulos globais. Quem envia as confirmações é o `ConfirmacoesModule`,
 * que importa este (nunca o contrário).
 */
@Module({
  controllers: [WhatsappWebController],
  providers: [WhatsappWebService],
  exports: [WhatsappWebService],
})
export class WhatsappWebModule {}
