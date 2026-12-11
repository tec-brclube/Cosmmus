/**
 * Setup global do Vitest: carrega o `.env` da raiz do monorepo e aponta o
 * `DATABASE_URL` para o schema `testes` (ver banco-de-testes.ts). O
 * global-setup.ts já aplicou as migrations nele.
 */
import { afterAll, vi } from 'vitest';
import { urlDoBancoDeTestes } from './banco-de-testes';

process.env.DATABASE_URL = urlDoBancoDeTestes();

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
