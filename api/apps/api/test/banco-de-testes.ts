import { config } from 'dotenv';
import { resolve } from 'node:path';

/**
 * Os testes de banco usam o Postgres do dev (docker compose), mas num **schema
 * separado** (`testes`): podem criar e apagar à vontade sem tocar nos dados de
 * quem está desenvolvendo.
 */
export function urlDoBancoDeTestes(): string {
  config({ path: resolve(__dirname, '../../../.env'), quiet: true });
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://cosmmus:cosmmus@localhost:5434/cosmmus_whatsapp');
  url.searchParams.set('schema', 'testes');
  return url.toString();
}
