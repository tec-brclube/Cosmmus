import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CATALOGO_PERMISSOES, type Permissao } from '@cosmmus/shared';
import { IS_PUBLIC_KEY } from '../common/auth/public.decorator';
import type { UsuarioLogado } from '../common/auth/usuario-logado';
import { PERMITE_KEY } from './permite.decorator';
import { SO_LOGADO_KEY } from './so-logado.decorator';
import { PermissoesService } from './permissoes.service';

const ROTULO = new Map<string, string>(CATALOGO_PERMISSOES.map((p) => [p.chave, p.rotulo]));

/**
 * Roda depois do `JwtAuthGuard`. Decide `@Permite` e `@SoLogado`.
 *
 * ⚠️ Diferença do ERP: rota sem decisão de acesso é **recusada**, não liberada.
 * O teste `acesso.spec.ts` garante que toda rota declara uma.
 */
@Injectable()
export class PermissoesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissoes: PermissoesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const alvos = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, alvos)) return true;
    const user = context.switchToHttp().getRequest<{ user?: UsuarioLogado }>().user;
    if (!user) throw new ForbiddenException();

    const exigidas = this.reflector.getAllAndOverride<Permissao[] | undefined>(PERMITE_KEY, alvos);
    if (exigidas?.length) {
      if (await this.permissoes.pode(user.userId, ...exigidas)) return true;
      throw new ForbiddenException(`Sem permissão: ${exigidas.map((c) => ROTULO.get(c) ?? c).join(' ou ')}.`);
    }
    if (this.reflector.getAllAndOverride<boolean>(SO_LOGADO_KEY, alvos)) {
      if (await this.permissoes.ativo(user.userId)) return true;
      throw new ForbiddenException('Seu acesso não está ativo.');
    }
    throw new ForbiddenException('Rota sem decisão de acesso.');
  }
}
