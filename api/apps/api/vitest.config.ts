import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Sem `globals: true` — imports explícitos (`import { describe, it } from 'vitest'`), como no ERP.
    globals: false,
    environment: 'node',
    // global-setup.ts aplica as migrations no schema `testes`; setup.ts aponta o DATABASE_URL para ele.
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    // Os testes de banco limpam tabelas inteiras do schema `testes`: um arquivo por vez.
    fileParallelism: false,
    pool: 'forks',
    unstubEnvs: true,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // O nest build deixa cópias .js dos specs em dist/. Sem este filtro, o Vitest tenta rodá-las.
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    exclude: ['node_modules/**', 'dist/**'],
  },
});
