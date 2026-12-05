import AxeBuilder from '@axe-core/playwright';
import { EN_REMOTO, URL_DATOS, expect, test } from './fixtures';

/**
 * Formulario de comunicación contra la API FICTICIA (datos-prueba.invalid): la llamada a la
 * Edge Function se intercepta; no se envía nada a ningún servidor real.
 */
test.skip(EN_REMOTO, 'requiere la compilación de pruebas (API interceptada)');

/** Genera con el propio navegador un JPEG auténtico de PRUEBA (40×30 px). */
async function jpegDePrueba(page: import('@playwright/test').Page): Promise<Buffer> {
  const datos = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 30;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0187c4';
    ctx.fillRect(0, 0, 40, 30);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]!;
  });
  return Buffer.from(datos, 'base64');
}

const RECIBO = {
  codigo_publico: 'GSB-2026-000123',
  codigo_seguimiento: 'PRUEBA-AAAA-BBBB',
  fotos_recibidas: 1,
  fotos_enviadas: 1,
};

test('muestra el resumen de errores enlazado y no envía nada si faltan datos', async ({ page }) => {
  let enviadas = 0;
  await page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) => {
    enviadas += 1;
    return r.fulfill({ status: 201, json: RECIBO });
  });
  await page.goto('comunicar/');
  await page.getByRole('button', { name: 'Enviar la incidencia' }).click();
  const resumen = page.getByTestId('resumen-errores');
  await expect(resumen).toBeVisible();
  await expect(resumen.getByRole('link')).toHaveCount(5);
  await expect(page.getByLabel('Título breve *')).toHaveAttribute('aria-invalid', 'true');
  await resumen.getByRole('link', { name: /Elige el tipo de barrera/ }).click();
  await expect(page.getByLabel('Tipo de barrera *')).toBeFocused();
  expect(enviadas).toBe(0);
});

test('envía una incidencia de PRUEBA con el centro del mapa y una foto, y muestra el código privado', async ({
  page,
}) => {
  let cuerpo = '';
  await page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) => {
    cuerpo = r.request().postDataBuffer()?.toString('latin1') ?? '';
    return r.fulfill({ status: 201, json: RECIBO });
  });
  await page.goto('comunicar/');
  await page.getByRole('button', { name: 'Usar el centro del mapa como ubicación' }).click();
  await expect(page.getByTestId('estado-ubicacion')).toContainText('centro del mapa');
  await page.getByLabel('Referencia del lugar (opcional)').fill('PRUEBA calle ficticia');
  await page.getByLabel('Tipo de barrera *').selectOption('vados-rebajes');
  await page.getByLabel('Título breve *').fill('PRUEBA bordillo sin rebaje');
  await page.getByLabel('Descripción *').fill('PRUEBA: descripción sintética, no es real');
  await page.getByLabel('Personas mayores').check();
  await page.getByLabel('Añadir fotografías desde la cámara o la galería').setInputFiles({
    name: 'prueba.jpg',
    mimeType: 'image/jpeg',
    buffer: await jpegDePrueba(page),
  });
  await expect(page.getByRole('img', { name: 'Vista previa de la fotografía 1' })).toBeVisible();
  await page.getByLabel('He leído la información de privacidad. *').check();
  await page.getByRole('button', { name: 'Enviar la incidencia' }).click();

  const recibo = page.getByTestId('recibo');
  await expect(recibo).toBeVisible();
  await expect(page.getByRole('heading', { name: /Incidencia recibida/ })).toBeFocused();
  await expect(page.getByTestId('codigo-seguimiento')).toHaveText('PRUEBA-AAAA-BBBB');
  await expect(recibo).toContainText('Fotografías recibidas: 1 de 1');
  await expect(recibo.getByRole('link', { name: 'Consultar mi incidencia' })).toHaveAttribute(
    'href',
    /\/seguimiento\/$/,
  );

  expect(cuerpo).toContain('"categorias":["vados-rebajes"]');
  expect(cuerpo).toContain('"perfiles":["personas_mayores"]');
  expect(cuerpo).toContain('name="fotos"');
  expect(cuerpo).toContain('name="sitio_web"');
});

test('el correo exige consentimiento y un error del servidor se muestra sin perder los datos', async ({
  page,
}) => {
  await page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) =>
    r.fulfill({ status: 429, json: { error: 'Se han recibido demasiados envíos. PRUEBA.' } }),
  );
  await page.goto('comunicar/');
  await page.getByRole('button', { name: 'Usar el centro del mapa como ubicación' }).click();
  await page.getByLabel('Tipo de barrera *').selectOption('otras');
  await page.getByLabel('Título breve *').fill('PRUEBA de error');
  await page.getByLabel('Descripción *').fill('PRUEBA: el servidor responde con un error');
  await page.getByLabel('Correo electrónico (opcional)').fill('prueba@ejemplo.invalid');
  await page.getByLabel('He leído la información de privacidad. *').check();
  await page.getByRole('button', { name: 'Enviar la incidencia' }).click();
  await expect(page.getByTestId('resumen-errores')).toContainText('consentimiento');

  await page.getByLabel(/Consiento que se guarde mi correo/).check();
  await page.getByRole('button', { name: 'Enviar la incidencia' }).click();
  await expect(page.getByTestId('resumen-errores')).toContainText('demasiados envíos');
  await expect(page.getByLabel('Título breve *')).toHaveValue('PRUEBA de error');
});

test('axe sin infracciones con el resumen de errores visible', async ({ page }) => {
  await page.goto('comunicar/');
  await page.getByRole('button', { name: 'Enviar la incidencia' }).click();
  await expect(page.getByTestId('resumen-errores')).toBeVisible();
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
});
