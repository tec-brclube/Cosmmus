import { SetMetadata } from '@nestjs/common';
import type { Permissao } from '@cosmmus/shared';

export const PERMITE_KEY = 'permite';

/** Exige **uma** das permissões listadas (o `@Permite` do ERP). */
export const Permite = (...chaves: Permissao[]) => SetMetadata(PERMITE_KEY, chaves);
