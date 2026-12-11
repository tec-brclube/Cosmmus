import { ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';

/**
 * O `AuthGuard('google')` com duas coisas a mais:
 * - pede ao Google a tela de escolha de conta já filtrada pelo domínio
 *   (`hd=cosmmus.com`). É só conveniência — quem confere é o `AuthService`;
 * - no callback, quando o Google recusa (ou a pessoa cancela), não estoura 401:
 *   deixa `req.user` vazio e guarda o motivo, e o controller manda para a tela
 *   de login com a frase.
 */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  constructor(private readonly config: ConfigService) {
    super();
  }

  override getAuthenticateOptions(_context: ExecutionContext) {
    return { hd: this.config.get<string>('ACESSO_DOMINIO') || 'cosmmus.com', prompt: 'select_account', session: false };
  }

  override handleRequest<TUser>(err: unknown, user: TUser, info: unknown, context: ExecutionContext): TUser {
    if (err || !user) {
      const req = context.switchToHttp().getRequest<{ erroLogin?: string }>();
      const motivo = err instanceof Error ? err.message : (info as { message?: string } | undefined)?.message;
      req.erroLogin = motivo || 'O login com o Google não foi concluído.';
      return null as TUser;
    }
    return user;
  }
}
