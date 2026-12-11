import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UsuarioLogado } from './usuario-logado';

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): UsuarioLogado => {
  const req = ctx.switchToHttp().getRequest<{ user?: UsuarioLogado }>();
  if (!req.user) {
    throw new Error('CurrentUser usado em rota sem JwtAuthGuard.');
  }
  return req.user;
});
