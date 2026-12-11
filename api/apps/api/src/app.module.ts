import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { CryptoModule } from './common/crypto/crypto.module';
import { PrismaModule } from './common/prisma/prisma.module';
import { ZodErrorFilter } from './common/zod/zod-error.filter';
import { ConfirmacoesModule } from './confirmacoes/confirmacoes.module';
import { FormulariosModule } from './formularios/formularios.module';
import { HealthModule } from './health/health.module';
import { PermissoesGuard } from './permissoes/permissoes.guard';
import { PermissoesModule } from './permissoes/permissoes.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { WhatsappWebModule } from './whatsapp-web/whatsapp-web.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    CryptoModule,
    PermissoesModule,
    AuthModule,
    UsuariosModule,
    HealthModule,
    FormulariosModule,
    WhatsappWebModule,
    ConfirmacoesModule,
  ],
  providers: [
    // A ordem importa: primeiro o token (quem é), depois a permissão (o que pode).
    // Toda rota precisa dos dois, menos as `@Public()` (o que o site chama, login, health).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissoesGuard },
    { provide: APP_FILTER, useClass: ZodErrorFilter },
  ],
})
export class AppModule {}
