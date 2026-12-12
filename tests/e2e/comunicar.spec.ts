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
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
  const resumen = page.getByTestId('resumen-errores');
  await expect(resumen).toBeVisible();
  await expect(resumen.getByRole('link')).toHaveCount(5);
  await expect(page.getByLabel('Título breve *')).toHaveAttribute('aria-invalid', 'true');
  await resumen.getByRole('link', { name: /Indica qué dificultad has detectado/ }).click();
  await expect(page.getByLabel('¿Qué dificultad has detectado? *')).toBeFocused();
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
  await page.getByLabel('¿Qué dificultad has detectado? *').selectOption('vados-rebajes');
  await page.getByLabel('Título breve *').fill('PRUEBA bordillo sin rebaje');
  await page
    .getByLabel('Cuéntanos qué problema has encontrado *')
    .fill('PRUEBA: descripción sintética, no es real');
  await page.getByLabel('Personas mayores').check();
  await page.getByLabel('Añadir fotografías (hasta 6)').setInputFiles({
    name: 'prueba.jpg',
    mimeType: 'image/jpeg',
    buffer: await jpegDePrueba(page),
  });
  await expect(page.getByRole('img', { name: 'Vista previa de la fotografía 1' })).toBeVisible();
  await page.getByLabel('He leído la información de privacidad. *').check();
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();

  const recibo = page.getByTestId('recibo');
  await expect(recibo).toBeVisible();
  await expect(page.getByRole('heading', { name: /Comunicación recibida/ })).toBeFocused();
  await expect(page.getByTestId('codigo-seguimiento')).toHaveText('PRUEBA-AAAA-BBBB');
  // GSB-184: se explica que está pendiente de revisión y por qué aún no está en el mapa.
  await expect(page.getByTestId('explicacion-revision')).toContainText(
    'Ahora está pendiente de revisión',
  );
  await expect(page.getByTestId('explicacion-revision')).toContainText(
    'todavía no aparece en el mapa público',
  );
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
  await page.getByLabel('¿Qué dificultad has detectado? *').selectOption('otras');
  await page.getByLabel('Título breve *').fill('PRUEBA de error');
  await page
    .getByLabel('Cuéntanos qué problema has encontrado *')
    .fill('PRUEBA: el servidor responde con un error');
  await page.getByLabel('Correo electrónico (opcional)').fill('prueba@ejemplo.invalid');
  await page.getByLabel('He leído la información de privacidad. *').check();
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
  await expect(page.getByTestId('resumen-errores')).toContainText('consentimiento');

  await page.getByLabel(/Consiento que se guarde mi correo/).check();
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
  await expect(page.getByTestId('resumen-errores')).toContainText('demasiados envíos');
  await expect(page.getByLabel('Título breve *')).toHaveValue('PRUEBA de error');
});

test('axe sin infracciones con el resumen de errores visible', async ({ page }) => {
  await page.goto('comunicar/');
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
  await expect(page.getByTestId('resumen-errores')).toBeVisible();
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
});

/** Lee del cuerpo multipart el JSON de la incidencia enviada. */
function datosEnviados(cuerpo: string): { lat: number; lng: number; referencia_lugar?: string } {
  const m = /\{[^{}]*"lat"[^{}]*\}/.exec(cuerpo);
  if (!m) throw new Error('No se encuentran las coordenadas en el envío');
  return JSON.parse(m[0]) as { lat: number; lng: number };
}

async function completarResto(page: import('@playwright/test').Page) {
  await page.getByLabel('¿Qué dificultad has detectado? *').selectOption('vados-rebajes');
  await page.getByLabel('Título breve *').fill('PRUEBA ubicación');
  await page
    .getByLabel('Cuéntanos qué problema has encontrado *')
    .fill('PRUEBA: descripción sintética, no es real');
  await page.getByLabel('He leído la información de privacidad. *').check();
}

test('GSB-182: tocar el mapa elige ese punto, muestra el marcador y lo envía', async ({
  page,
  isMobile,
}) => {
  let cuerpo = '';
  await page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) => {
    cuerpo = r.request().postDataBuffer()?.toString('latin1') ?? '';
    return r.fulfill({ status: 201, json: RECIBO });
  });
  await page.goto('comunicar/');
  await expect(page.getByTestId('ubicacion-pendiente')).toBeVisible();
  // GSB-184: las tres formas de indicar la ubicación, ninguna dependiente del GPS.
  // GSB-219: la explicación está en una ayuda «?» desplegable, accesible con teclado y lector.
  const ayuda = page.locator('#ayuda-ubicacion');
  await expect(ayuda).toBeHidden();
  await page.getByRole('button', { name: 'Ayuda: cómo indicar la ubicación' }).click();
  await expect(ayuda).toBeVisible();
  await expect(ayuda).toContainText('buscar una calle o dirección');
  await expect(ayuda).toContainText('seleccionar un punto en el mapa');
  await expect(ayuda).toContainText('utilizar tu ubicación actual');
  await page.keyboard.press('Escape');
  await expect(ayuda).toBeHidden();
  await expect(page.getByRole('button', { name: 'Utilizar mi ubicación actual' })).toBeVisible();
  const mapa = page.getByRole('group', {
    name: /Mapa para seleccionar dónde se encuentra el problema/,
  });
  await expect(
    page.getByRole('button', { name: 'Usar el centro del mapa como ubicación' }),
  ).toBeEnabled();
  await mapa.scrollIntoViewIfNeeded();
  const caja = (await mapa.boundingBox())!;
  const x = caja.x + caja.width * 0.3;
  const y = caja.y + caja.height * 0.6;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);

  await expect(page.getByTestId('estado-ubicacion')).toContainText('tocando el mapa');
  await expect(page.locator('.marcador-eleccion')).toHaveCount(1);
  await expect(page.getByTestId('ubicacion-elegida')).toBeVisible();
  const [lat, lng] = (await page.getByTestId('coordenadas').textContent())!.split(',').map(Number);
  // El marcador queda donde se tocó (tolerancia de 2 px por el redondeo).
  const m = (await page.locator('.marcador-eleccion').boundingBox())!;
  expect(Math.abs(m.x + m.width / 2 - x)).toBeLessThanOrEqual(2);
  expect(Math.abs(m.y + m.height / 2 - y)).toBeLessThanOrEqual(2);

  await completarResto(page);
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
  await expect(page.getByTestId('recibo')).toBeVisible();
  const d = datosEnviados(cuerpo);
  expect(d.lat).toBeCloseTo(lat!, 5);
  expect(d.lng).toBeCloseTo(lng!, 5);
});

test('GSB-182: el buscador del callejero centra el mapa en el portal y guarda sus coordenadas', async ({
  page,
  request,
  baseURL,
}) => {
  let cuerpo = '';
  await page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) => {
    cuerpo = r.request().postDataBuffer()?.toString('latin1') ?? '';
    return r.fulfill({ status: 201, json: RECIBO });
  });
  // Coordenadas oficiales del portal, leídas del mismo callejero que publica la web.
  const c = (await (await request.get(`${baseURL}datos/callejero.json`)).json()) as {
    vias: [string, string, number, number, [number, number, number, string?][]][];
  };
  const via = c.vias.find((v) => v[0] === 'Calle Alfonso Senra')!;
  const portal = via[4].find((p) => p[0] === 12)!;

  await page.goto('comunicar/');
  const buscador = page.getByRole('combobox', { name: 'Buscar una calle o dirección' });
  await buscador.fill('alfonso senra 12');
  const opcion = page.getByRole('option', { name: /Calle Alfonso Senra, 12/ });
  await expect(opcion).toBeVisible();
  await opcion.click();
  await expect(buscador).toHaveValue('Calle Alfonso Senra, 12');
  await expect(page.getByTestId('estado-ubicacion')).toContainText('Calle Alfonso Senra, 12');
  await expect(page.getByTestId('coordenadas')).toHaveText(
    `${portal[1].toFixed(5)}, ${portal[2].toFixed(5)}`,
  );
  await expect(page.getByTestId('portal-cercano')).toContainText('Calle Alfonso Senra, 12');
  await expect(page.getByTestId('portal-cercano')).toContainText('(a menos de 5 m)');
  // El mapa se ha centrado en el portal: el marcador está bajo la cruz central (se espera a que
  // termine la animación del zoom).
  await expect(async () => {
    const cruz = (await page.locator('.cruz-centro').boundingBox())!;
    const marca = (await page.locator('.marcador-eleccion').boundingBox())!;
    expect(Math.abs(marca.x + marca.width / 2 - (cruz.x + cruz.width / 2))).toBeLessThanOrEqual(2);
    expect(Math.abs(marca.y + marca.height / 2 - (cruz.y + cruz.height / 2))).toBeLessThanOrEqual(
      2,
    );
  }).toPass({ timeout: 5000 });
  // La referencia textual NO se rellena sola: es un dato distinto de las coordenadas.
  await expect(page.getByLabel('Referencia del lugar (opcional)')).toHaveValue('');

  await completarResto(page);
  await page.getByRole('button', { name: 'Enviar la comunicación' }).click();
  await expect(page.getByTestId('recibo')).toBeVisible();
  const d = datosEnviados(cuerpo);
  expect(d.lat).toBeCloseTo(portal[1], 6);
  expect(d.lng).toBeCloseTo(portal[2], 6);
});

test('GSB-182: el buscador se usa con el teclado y no envía el formulario con Intro', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'prueba de teclado');
  let enviadas = 0;
  await page.route(`${URL_DATOS}/functions/v1/enviar-incidencia`, (r) => {
    enviadas += 1;
    return r.fulfill({ status: 201, json: RECIBO });
  });
  await page.goto('comunicar/');
  const buscador = page.getByRole('combobox', { name: 'Buscar una calle o dirección' });
  await buscador.focus();
  await page.keyboard.type('plaza mayor');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(buscador).toHaveAttribute('aria-activedescendant', /op-0$/);
  await page.keyboard.press('Enter');
  await expect(buscador).toHaveValue(/^Plaza Mayor/);
  await expect(page.getByTestId('ubicacion-elegida')).toBeVisible();
  await page.keyboard.press('Enter');
  expect(enviadas).toBe(0);
  await expect(page.getByTestId('recibo')).toHaveCount(0);
});

test('GSB-182: axe sin infracciones con las sugerencias del callejero abiertas', async ({
  page,
}) => {
  await page.goto('comunicar/');
  await page.getByRole('combobox', { name: 'Buscar una calle o dirección' }).fill('calle');
  await expect(page.getByRole('listbox')).toBeVisible();
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
});

test('GSB-219: validación al salir de cada campo, sin perder lo escrito ni mostrar el resumen', async ({
  page,
}) => {
  await page.goto('comunicar/');
  const titulo = page.getByLabel('Título breve *');
  await titulo.fill('Rot');
  await titulo.blur();
  await expect(titulo).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#error-titulo')).toContainText('ahora tiene 3');
  await expect(page.getByTestId('resumen-errores')).toHaveCount(0);
  await titulo.fill('Rotura de acera');
  await expect(titulo).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('#error-titulo')).toHaveCount(0);
  const correo = page.getByLabel('Correo electrónico (opcional)');
  await correo.fill('no-es-un-correo');
  await correo.blur();
  await expect(page.locator('#error-email')).toContainText('nombre@dominio.es');
  await expect(correo).toHaveValue('no-es-un-correo');
  // El aviso del correo explica su utilidad (recuperar las incidencias; la compilación de pruebas
  // tiene la recuperación activada) y que es voluntario.
  await expect(page.getByTestId('aviso-correo')).toContainText('voluntario');
  await expect(page.getByTestId('aviso-correo')).toContainText('recuperar tus incidencias');
});

test('GSB-219: ayudas «?» con ratón, teclado y Esc; axe sin infracciones con una abierta', async ({
  page,
  isMobile,
}) => {
  await page.goto('comunicar/');
  const boton = page.getByRole('button', { name: 'Ayuda: el título' });
  const ayuda = page.locator('#ayuda-titulo');
  await expect(ayuda).toBeHidden();
  // El campo cita la ayuda aunque esté plegada: el lector de pantalla la anuncia siempre.
  await expect(page.getByLabel('Título breve *')).toHaveAccessibleDescription(/De 5 a 120/);
  if (!isMobile) {
    await boton.hover();
    await expect(ayuda).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(ayuda).toBeHidden();
  }
  await boton.focus();
  await page.keyboard.press('Enter');
  await expect(boton).toHaveAttribute('aria-expanded', 'true');
  await expect(ayuda).toBeVisible();
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(ayuda).toBeHidden();
  await expect(boton).toBeFocused();
});
