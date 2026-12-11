import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Rota aberta, sem login: o que o site chama (respostas e confirmações), o
 * login do Google e o health. Os guards globais deixam passar.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
