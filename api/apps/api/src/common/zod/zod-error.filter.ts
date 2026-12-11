import { ArgumentsHost, Catch, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { z } from '@cosmmus/shared';
import { recusaDeValidacao } from './zod-validation.pipe';

/**
 * `Schema.parse(...)` dentro de um service lança `ZodError`; sem este filtro o
 * Nest responderia 500. Dado inválido é recusa do cliente: vira o mesmo 400 do
 * `ZodPipe`. Copiado do ERP.
 */
@Catch(z.ZodError)
export class ZodErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('Validação');

  override catch(erro: z.ZodError, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<{ method?: string; originalUrl?: string } | undefined>();
    const campos = [...new Set(erro.issues.map((i) => i.path.join('.') || '(raiz)'))].join(', ');
    this.logger.warn(`${req?.method ?? '?'} ${req?.originalUrl ?? '?'} — recusado: ${campos}`);
    super.catch(recusaDeValidacao(erro.issues), host);
  }
}
