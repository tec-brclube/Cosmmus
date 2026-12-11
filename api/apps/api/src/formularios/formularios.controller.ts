import { Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Ip, Param, Post, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import {
  FiltroRespostasSchema,
  SalvarRespostaFormularioSchema,
  type FiltroRespostas,
  type SalvarRespostaFormulario,
} from '@cosmmus/shared';
import { Public } from '../common/auth/public.decorator';
import { lerOrigens } from '../common/origens';
import { ZodPipe } from '../common/zod/zod-validation.pipe';
import { Permite } from '../permissoes/permite.decorator';
import { FormulariosService } from './formularios.service';

@Controller('formularios')
export class FormulariosController {
  private readonly origens: Set<string>;

  constructor(
    private readonly svc: FormulariosService,
    config: ConfigService,
  ) {
    this.origens = lerOrigens(config.get<string>('API_CORS_ORIGIN'));
  }

  /**
   * Chamado pelo site a cada salvamento de um formulário (o mesmo corpo da
   * planilha). Público, mas só das origens do site; o resto do freio está no
   * service (chave do protocolo e limites).
   */
  @Public()
  @Post('respostas')
  @HttpCode(200)
  salvar(
    @Body(new ZodPipe(SalvarRespostaFormularioSchema)) body: SalvarRespostaFormulario,
    @Headers('origin') origem: string | undefined,
    @Ip() ip: string,
  ) {
    if (!origem || !this.origens.has(origem.replace(/\/$/, ''))) throw new ForbiddenException('Origem não permitida.');
    return this.svc.salvar(body, ip);
  }

  @Get('resumo')
  @Permite('formularios.ver')
  resumo() {
    return this.svc.resumo();
  }

  @Get('respostas')
  @Permite('formularios.ver')
  listar(@Query(new ZodPipe(FiltroRespostasSchema)) filtro: FiltroRespostas) {
    return this.svc.listar(filtro);
  }

  @Get('respostas/:id')
  @Permite('formularios.ver')
  detalhe(@Param('id') id: string) {
    return this.svc.detalhe(id);
  }

  @Get('exportar')
  @Permite('formularios.exportar')
  @Header('Cache-Control', 'no-store')
  async exportar(@Query(new ZodPipe(FiltroRespostasSchema)) filtro: FiltroRespostas, @Res() res: Response) {
    const { nomeArquivo, csv } = await this.svc.exportarCsv(filtro);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
    res.send(csv);
  }
}
