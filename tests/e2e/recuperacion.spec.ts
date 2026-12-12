import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { EN_REMOTO, expect, test, URL_DATOS } from './fixtures';

/**
 * «Recuperar mis incidencias» (/seguimiento/recuperar/, GSB-219). La compilación de pruebas
 * activa la función; la del servidor se SIMULA con datos de PRUEBA.
 */
test.skip(EN_REMOTO, 'La recuperación no está activada en la web publicada.');

const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const TESTIGO = 'b'.repeat(64); // ficticio
const MENSAJE = 'Si esa dirección tiene incidencias, recibirás en unos minutos un enlace (PRUEBA).';
const FILAS = [
  {
    codigo_publico: 'GSB-2026-000042',
    estado: 'pendiente_revision',
    recibida_en: '2026-12-05T10:00:00Z',
    actualizada_en: '2026-12-05T11:00:00Z',
    visible_en_el_mapa: false,
  },
  {
    codigo_publico: 'GSB-2026-000007',
    estado: 'publicada',
    recibida_en: '2026-12-01T10:00:00Z',
    actualizada_en: '2026-12-02T11:00:00Z',
    visible_en_el_mapa: true,
  },
];

async function simular(
  page: Page,
  responder: (cuerpo: Record<string, unknown>) => { status: number; json: unknown },
) {
  const cuerpos: Record<string, unknown>[] = [];
  await page.route(`${URL_DATOS}/functions/v1/recuperar-incidencias`, (route) => {
    const cuerpo = route.request().postDataJSON() as Record<string, unknown>;
    cuerpos.push(cuerpo);
    const r = responder(cuerpo);
    return route.fulfill({ status: r.status, json: r.json });
  });
  return cuerpos;
}

test('pedir el enlace: valida el correo, responde de forma genérica y no guarda nada', async ({
  page,
}) => {
  const cuerpos = await simular(page, () => ({ status: 202, json: { mensaje: MENSAJE } }));
  await page.goto('seguimiento/recuperar/');
  await expect(page.locator('h1')).toHaveText('Recuperar mis incidencias');

  const boton = page.getByRole('button', { name: 'Enviarme el enlace' });
  const campo = page.getByLabel('Tu correo electrónico');
  await campo.fill('no-es-un-correo');
  await boton.click();
  await expect(campo).toHaveAttribute('aria-invalid', 'true');
  await expect(campo).toBeFocused();
  await expect(page.getByText('Escribe una dirección de correo válida')).toBeVisible();
  expect(cuerpos).toHaveLength(0);

  await campo.fill('persona.prueba@ejemplo.invalid');
  await boton.click();
  await expect(page.getByTestId('recuperacion-solicitada')).toContainText(MENSAJE);
  await expect(page.getByRole('heading', { name: 'Solicitud recibida' })).toBeFocused();
  expect(cuerpos).toEqual([
    { accion: 'solicitar', email: 'persona.prueba@ejemplo.invalid', sitio_web: '' },
  ]);
  await expect(campo).toHaveValue('');
  const almacenado = await page.evaluate(() => [
    localStorage.length,
    sessionStorage.length,
    document.cookie,
  ]);
  expect(almacenado).toEqual([0, 0, '']);

  const axe = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
  expect(axe.violations).toEqual([]);
});

test('el enlace del correo muestra todas las incidencias y se borra de la dirección', async ({
  page,
}) => {
  const cuerpos = await simular(page, () => ({ status: 200, json: { incidencias: FILAS } }));
  await page.goto(`seguimiento/recuperar/#t=${TESTIGO}`);
  const lista = page.getByTestId('recuperacion-lista');
  await expect(lista.getByRole('heading', { name: 'Tus 2 incidencias' })).toBeFocused();
  await expect(lista.getByRole('heading', { level: 3 })).toHaveText([
    'Incidencia GSB-2026-000042',
    'Incidencia GSB-2026-000007',
  ]);
  await expect(lista).toContainText('Recibida, pendiente de revisión');
  await expect(lista.getByRole('link', { name: 'Ver la ficha de GSB-2026-000007' })).toBeVisible();
  await expect(lista.getByRole('link', { name: /GSB-2026-000042/ })).toHaveCount(0);
  expect(cuerpos).toEqual([{ accion: 'consultar', testigo: TESTIGO }]);
  expect(page.url()).not.toContain(TESTIGO);
  expect(page.url()).not.toContain('#');

  const axe = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
  expect(axe.violations).toEqual([]);
});

test('un enlace caducado o mal copiado explica qué hacer', async ({ page }) => {
  await simular(page, () => ({
    status: 404,
    json: { error: 'El enlace no es válido o ha caducado. Pide uno nuevo.' },
  }));
  await page.goto(`seguimiento/recuperar/#t=${TESTIGO}`);
  await expect(page.getByTestId('recuperacion-error')).toContainText('ha caducado');
  await expect(page.getByRole('button', { name: 'Enviarme el enlace' })).toBeVisible();

  await page.goto('seguimiento/recuperar/#t=corto');
  await expect(page.getByTestId('recuperacion-error')).toContainText('Pide uno nuevo');
});

test('límite de solicitudes: mensaje claro', async ({ page }) => {
  await simular(page, () => ({ status: 429, json: { error: 'x' } }));
  await page.goto('seguimiento/recuperar/');
  await page.getByLabel('Tu correo electrónico').fill('persona.prueba@ejemplo.invalid');
  await page.getByRole('button', { name: 'Enviarme el enlace' }).click();
  await expect(page.getByTestId('recuperacion-error')).toContainText('demasiadas solicitudes');
});
