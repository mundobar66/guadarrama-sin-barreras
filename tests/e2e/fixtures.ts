import { test as base, type Page } from '@playwright/test';
import { detallePrueba, listaPrueba } from '../datos-prueba/incidencias';

/**
 * Fixtures comunes de las pruebas e2e.
 *
 * - Las teselas de OpenStreetMap se sustituyen por una imagen en blanco (pruebas deterministas,
 *   sin depender de la red ni cargar los servidores de OSM).
 * - La API de datos (`https://datos-prueba.invalid`, ver `npm run build:pruebas`) se intercepta y
 *   responde con DATOS SINTÉTICOS marcados como PRUEBA. Nunca llegan a la web publicada.
 */
export const URL_DATOS = 'https://datos-prueba.invalid';
export const EN_REMOTO = Boolean(process.env.PLAYWRIGHT_BASE_URL);
export const TOTAL_PRUEBA = 30;
export const CODIGO_DETALLE = 'GSB-2026-000007';

/**
 * Ruta base de la compilación: "/guadarrama-sin-barreras" (GitHub Pages) o "" (dominio propio,
 * NEXT_PUBLIC_BASE_PATH="/"). Igual que src/config/base-path.ts.
 */
const RUTA = process.env.NEXT_PUBLIC_BASE_PATH ?? '/guadarrama-sin-barreras';
export const RUTA_BASE = RUTA === '/' ? '' : RUTA.replace(/\/+$/, '');
/** La ruta base escapada para usarla en expresiones regulares. */
export const RUTA_BASE_RE = RUTA_BASE.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const PNG_VACIO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

export type ModoDatos = 'lista' | 'vacia' | 'error';

export async function interceptarDatos(page: Page, modo: ModoDatos) {
  const llamadas: string[] = [];
  await page.route(`${URL_DATOS}/rest/v1/rpc/**`, async (route) => {
    const req = route.request();
    const funcion = new URL(req.url()).pathname.split('/').pop()!;
    llamadas.push(funcion);
    const cuerpo = req.postDataJSON() ?? {};
    if (modo === 'error') return route.fulfill({ status: 503, body: '{}' });
    if (funcion === 'incidencias_publicas') {
      const todas = modo === 'vacia' ? [] : listaPrueba(TOTAL_PRUEBA);
      const desde = Number(cuerpo.p_desplazamiento ?? 0);
      return route.fulfill({ json: todas.slice(desde, desde + Number(cuerpo.p_limite ?? 100)) });
    }
    if (funcion === 'incidencia_publica') {
      return route.fulfill({ json: cuerpo.p_codigo === CODIGO_DETALLE ? detallePrueba(7) : null });
    }
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.route(`${URL_DATOS}/storage/v1/object/public/fotos-publicas/**`, (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG_VACIO }),
  );
  return llamadas;
}

export const test = base.extend<{ datos: ModoDatos; llamadasApi: string[] }>({
  datos: ['lista', { option: true }],
  llamadasApi: [
    async ({ page, datos }, use) => {
      await page.route('https://tile.openstreetmap.org/**', (route) =>
        route.fulfill({ contentType: 'image/png', body: PNG_VACIO }),
      );
      // Salvaguarda (GSB-118): ninguna prueba puede crear incidencias en producción. Contra la web
      // publicada se aborta cualquier llamada a la función de envío.
      if (EN_REMOTO) await page.route('**/functions/v1/enviar-incidencia**', (r) => r.abort());
      await use(await interceptarDatos(page, datos));
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
