import { Global, Module } from '@nestjs/common';
import { FuncoesController, PermissoesUsuarioController } from './permissoes.controller';
import { PermissoesService } from './permissoes.service';

/** Global: o guard, o login e os usuários usam o mesmo `PermissoesService` (e o mesmo cache). */
@Global()
@Module({
  providers: [PermissoesService],
  controllers: [FuncoesController, PermissoesUsuarioController],
  exports: [PermissoesService],
})
export class PermissoesModule {}
