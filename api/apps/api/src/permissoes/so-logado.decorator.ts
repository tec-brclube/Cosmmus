import { SetMetadata } from '@nestjs/common';

export const SO_LOGADO_KEY = 'soLogado';

/**
 * Rota liberada a **qualquer pessoa logada e ativa**, de propósito: o que é da
 * própria pessoa (`/auth/me`). Marca explícita para o teste "nenhuma rota sem
 * decisão de acesso" saber que não foi esquecida.
 */
export const SoLogado = () => SetMetadata(SO_LOGADO_KEY, true);
