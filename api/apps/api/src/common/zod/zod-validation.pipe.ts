import { BadRequestException, PipeTransform } from '@nestjs/common';
import { z } from '@cosmmus/shared';
type ZodIssue = z.ZodIssue;

/**
 * A recusa de validação no mesmo formato do ERP: `message` genérica e o motivo
 * em `issues`. Usada pelo `ZodPipe` e pelo `ZodErrorFilter`.
 */
export function recusaDeValidacao(issues: ZodIssue[]): BadRequestException {
  return new BadRequestException({
    message: 'Validação falhou',
    issues: issues.map((i) => ({ path: i.path.join('.'), message: i.message, code: i.code })),
  });
}

/**
 * Pipe que valida + transforma body/query/param contra um schema Zod.
 *
 * Uso:
 *   @Body(new ZodPipe(ConfirmacaoFormularioSchema))
 */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T, z.ZodTypeDef, unknown>) {}

  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (!r.success) throw recusaDeValidacao(r.error.issues);
    return r.data;
  }
}
