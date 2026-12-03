import { defineConfig } from 'vitest/config';

/** Pruebas de base de datos (F1): requieren PostgreSQL local o el contenedor de CI. */
export default defineConfig({
  test: {
    include: ['tests/db/**/*.test.ts'],
    globalSetup: ['./tests/db/preparacion-global.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
