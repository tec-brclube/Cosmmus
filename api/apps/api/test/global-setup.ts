import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { urlDoBancoDeTestes } from './banco-de-testes';

/** Antes da suíte: aplica as migrations no schema `testes` (cria na primeira vez). */
export default function setup() {
  const raiz = resolve(__dirname, '../../..');
  execFileSync(resolve(raiz, 'packages/db/node_modules/.bin/prisma'), ['migrate', 'deploy', '--schema', resolve(raiz, 'packages/db/prisma/schema.prisma')], {
    env: { ...process.env, DATABASE_URL: urlDoBancoDeTestes() },
    stdio: 'pipe',
  });
}
