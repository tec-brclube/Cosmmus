import { Module } from '@nestjs/common';
import { FormulariosController } from './formularios.controller';
import { FormulariosService } from './formularios.service';

@Module({
  providers: [FormulariosService],
  controllers: [FormulariosController],
})
export class FormulariosModule {}
