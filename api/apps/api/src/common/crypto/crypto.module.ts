import { Global, Module } from '@nestjs/common';
import { CryptoService } from './crypto.service';

/** Módulo global de criptografia simétrica — cifra a sessão do WhatsApp no banco. */
@Global()
@Module({
  providers: [CryptoService],
  exports: [CryptoService],
})
export class CryptoModule {}
