import { Module } from '@nestjs/common';
import { WhatsappWebModule } from '../whatsapp-web/whatsapp-web.module';
import { ConfirmacoesController } from './confirmacoes.controller';
import { ConfirmacoesService } from './confirmacoes.service';
import { FilaConfirmacaoService } from './fila-confirmacao.service';
import { MensagensService } from './mensagens.service';

/** A confirmação por WhatsApp dos formulários do site: o endereço público, a fila e a trilha. */
@Module({
  imports: [WhatsappWebModule],
  controllers: [ConfirmacoesController],
  providers: [ConfirmacoesService, FilaConfirmacaoService, MensagensService],
})
export class ConfirmacoesModule {}
