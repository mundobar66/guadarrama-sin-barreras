import { defineConfig, devices } from '@playwright/test';

// Puerto configurable para poder ejecutar varias copias de trabajo en paralelo sin compartir servidor.
const PORT = Number(process.env.GSB_E2E_PORT ?? 4173);
const RUTA = process.env.NEXT_PUBLIC_BASE_PATH ?? '/guadarrama-sin-barreras';
// "/" = dominio propio en la raíz (igual que src/config/base-path.ts).
const BASE_PATH = RUTA === '/' ? '' : RUTA.replace(/\/+$/, '');
const LOCAL_URL = `http://127.0.0.1:${PORT}${BASE_PATH}/`;

/**
 * URL remota opcional (p. ej. la web publicada en GitHub Pages). Si se define,
 * las pruebas se ejecutan contra ella y no se arranca el servidor local.
 */
const REMOTE_URL = process.env.PLAYWRIGHT_BASE_URL?.replace(/\/?$/, '/');

/**
 * Por defecto, las pruebas e2e se ejecutan contra la exportación estática (`out/`)
 * servida bajo la misma ruta base que GitHub Pages. Requiere `npm run build` previo.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: REMOTE_URL ?? LOCAL_URL,
    trace: 'off',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
  webServer: REMOTE_URL
    ? undefined
    : {
        command: `node scripts/serve-static.mjs --port ${PORT}`,
        url: LOCAL_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
