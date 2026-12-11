/**
 * 🔒 Toda rota declara quem pode chamá-la: `@Public()`, `@Permite(...)` ou
 * `@SoLogado()` — no método ou no controller. Rota sem decisão é recusada pelo
 * `PermissoesGuard`; este teste acusa antes, na hora de escrever.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../src/common/auth/public.decorator';
import { PERMITE_KEY } from '../src/permissoes/permite.decorator';
import { SO_LOGADO_KEY } from '../src/permissoes/so-logado.decorator';

function arquivosDeController(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? arquivosDeController(join(dir, e.name)) : e.name.endsWith('.controller.ts') ? [join(dir, e.name)] : [],
  );
}

describe('decisão de acesso em toda rota', () => {
  it('nenhuma rota sem @Public, @Permite ou @SoLogado', async () => {
    const semDecisao: string[] = [];
    let rotas = 0;
    for (const arquivo of arquivosDeController(resolve(__dirname, '../src'))) {
      const mod = (await import(arquivo)) as Record<string, unknown>;
      for (const classe of Object.values(mod)) {
        if (typeof classe !== 'function' || Reflect.getMetadata(PATH_METADATA, classe) === undefined) continue;
        const proto = (classe as { prototype: Record<string, unknown> }).prototype;
        for (const nome of Object.getOwnPropertyNames(proto)) {
          const metodo = proto[nome];
          if (nome === 'constructor' || typeof metodo !== 'function' || Reflect.getMetadata(METHOD_METADATA, metodo) === undefined) continue;
          rotas++;
          const decidida = [IS_PUBLIC_KEY, PERMITE_KEY, SO_LOGADO_KEY].some(
            (k) => Reflect.getMetadata(k, metodo) !== undefined || Reflect.getMetadata(k, classe) !== undefined,
          );
          if (!decidida) semDecisao.push(`${(classe as { name: string }).name}.${nome}`);
        }
      }
    }
    expect(rotas).toBeGreaterThan(20);
    expect(semDecisao).toEqual([]);
  });
});
