import AxeBuilder from '@axe-core/playwright';
import { CODIGO_DETALLE, EN_REMOTO, TOTAL_PRUEBA, expect, test } from './fixtures';

/**
 * Mapa público (F2). Las pruebas con datos usan la API interceptada con DATOS DE PRUEBA y solo
 * se ejecutan contra la compilación local (`npm run build:pruebas`). Contra la web publicada,
 * conectada a la API real desde F3 (GSB-062), solo se comprueba que el mapa carga sin errores:
 * el número de incidencias publicadas cambia con el tiempo y no se fija aquí.
 */
const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const recuento = (page: import('@playwright/test').Page) => page.getByTestId('recuento');

test.describe('web publicada conectada a la API', () => {
  test.skip(!EN_REMOTO, 'solo contra la web publicada');

  test('carga el mapa y el recuento de incidencias publicadas, sin errores', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('mapa-leaflet')).toBeVisible();
    await expect(recuento(page)).toHaveText(
      /^(Todavía no hay incidencias publicadas\.|1 incidencia publicada\.|\d+ incidencias publicadas\.)/,
    );
    // Conectada: ni el aviso de «sin configurar» ni el error de carga.
    await expect(page.getByTestId('aviso-sin-datos')).toHaveCount(0);
    await expect(page.getByText('No se han podido cargar las incidencias.')).toHaveCount(0);
  });
});

test.describe('con datos de prueba', () => {
  test.skip(EN_REMOTO, 'requiere la API interceptada de la compilación de pruebas');

  test('carga las incidencias en el mapa y en el listado equivalente', async ({ page }) => {
    await page.goto('./');
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible();
    const listado = page.getByRole('list', { name: 'Incidencias' });
    await expect(listado.getByRole('listitem')).toHaveCount(20);
    await expect(
      page.getByRole('button', { name: /Mostrar más incidencias \(10 restantes\)/ }),
    ).toBeVisible();
    // Cada elemento del listado indica el estado con texto.
    await expect(listado.getByRole('listitem').first()).toContainText(/Estado/);
  });

  test('los filtros actualizan mapa, listado y recuento, y se guardan en la URL', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    await page.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('solucionada');
    await expect(recuento(page)).toHaveText('6 de 30 cumplen los filtros.');
    await expect(page).toHaveURL(/\?estado=solucionada$/);
    const items = page.getByRole('list', { name: 'Incidencias' }).getByRole('listitem');
    await expect(items).toHaveCount(6);
    for (const item of await items.all()) await expect(item).toContainText('Solucionada');

    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Estado', exact: true })).toHaveValue(
      'solucionada',
    );
    await expect(recuento(page)).toHaveText('6 de 30 cumplen los filtros.');

    await page.getByRole('button', { name: 'Quitar los filtros' }).click();
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    await expect(page).not.toHaveURL(/\?/);
  });

  test('«Ver en el mapa» abre la incidencia en el mapa sin usar el ratón', async ({ page }) => {
    await page.goto('./');
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    const primera = page.getByRole('list', { name: 'Incidencias' }).getByRole('listitem').first();
    const titulo = (await primera.getByRole('heading', { level: 4 }).textContent())!.trim();
    const codigo = (await primera.locator('dd').nth(1).textContent())!.trim();
    await primera
      .getByRole('button', { name: new RegExp(`^Ver en el mapa la incidencia «${titulo}»$`) })
      .focus();
    await page.keyboard.press('Enter');
    const popup = page.locator('.leaflet-popup');
    await expect(popup).toContainText(titulo);
    await expect(popup).toContainText(codigo);
    await expect(popup.getByRole('link', { name: 'Ver la ficha completa' })).toHaveAttribute(
      'href',
      `/guadarrama-sin-barreras/incidencia/?id=${codigo}`,
    );
    await expect(
      page.getByRole('button', { name: 'Cerrar la ventana de la incidencia' }),
    ).toBeVisible();
    // El marcador queda enfocado y tiene nombre accesible.
    await expect(page.locator('.leaflet-marker-icon:focus')).toHaveAttribute(
      'aria-label',
      new RegExp(titulo),
    );
  });

  test('el mapa es accesible por teclado y sus controles están en español', async ({ page }) => {
    await page.goto('./');
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    const mapa = page.getByRole('group', { name: 'Mapa de incidencias de Guadarrama' });
    await expect(mapa).toHaveAttribute('tabindex', '0');
    await expect(mapa).toHaveAttribute('aria-describedby', 'ayuda-mapa');
    await expect(page.getByRole('button', { name: 'Acercar', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Alejar', exact: true })).toBeVisible();
    await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
    // Los grupos de marcadores tienen nombre accesible.
    const grupos = page.locator('.contenedor-grupo');
    if ((await grupos.count()) > 0)
      await expect(grupos.first()).toHaveAccessibleName(/^Grupo de \d+ incidencias/);
  });

  test('ficha completa: estado, fotos con texto alternativo, actuaciones e historial', async ({
    page,
  }) => {
    await page.goto(`incidencia/?id=${CODIGO_DETALLE}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'PRUEBA 7: barrera ficticia de ejemplo' }),
    ).toBeVisible();
    await expect(page).toHaveTitle(
      /^PRUEBA 7: barrera ficticia de ejemplo · Guadarrama sin barreras$/,
    );
    await expect(page.getByTestId('codigo-incidencia')).toHaveText(CODIGO_DETALLE);
    await expect(
      page.getByRole('img', { name: 'PRUEBA: acera ficticia con un bordillo alto' }),
    ).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'PRUEBA: la misma acera ficticia con un rebaje' }),
    ).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'ruta maliciosa que debe descartarse' }),
    ).toHaveCount(0);
    await expect(page.locator('[data-autor="vxg"]')).toContainText(
      'Actuación de Vecinos por Guadarrama (VXG)',
    );
    await expect(page.locator('[data-autor="vxg"]')).not.toContainText('Acreditada');
    await expect(page.locator('[data-autor="ayuntamiento"]')).toContainText(
      'Actuación del Ayuntamiento',
    );
    await expect(page.locator('[data-autor="ayuntamiento"]')).toContainText(
      'Acreditada documentalmente',
    );
    await expect(page.getByRole('region', { name: 'Historial' }).getByRole('listitem')).toHaveCount(
      3,
    );
    await expect(page.getByTestId('mapa-leaflet')).toBeVisible();
    const axe = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
    expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);
  });

  test('ficha de un código inexistente', async ({ page }) => {
    await page.goto('incidencia/?id=GSB-2026-999999');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Incidencia no encontrada' }),
    ).toBeVisible();
  });

  test('un código mal formado no llega a consultar la API', async ({ page, llamadasApi }) => {
    await page.goto('incidencia/?id=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Incidencia no encontrada' }),
    ).toBeVisible();
    expect(llamadasApi.filter((f) => f === 'incidencia_publica')).toEqual([]);
  });

  test('axe sin infracciones con el mapa cargado y una ventana abierta', async ({ page }) => {
    await page.goto('./');
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
    await page
      .getByRole('button', { name: /^Ver en el mapa la incidencia/ })
      .first()
      .click();
    await expect(page.locator('.leaflet-popup')).toBeVisible();
    const axe = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
    expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);
  });

  test('con movimiento reducido el mapa no usa animaciones', async ({ browser }) => {
    // Leaflet marca con .leaflet-fade-anim el contenedor y crea .leaflet-proxy solo si hay
    // animaciones. Se comprueban ambos casos para que la prueba distinga de verdad.
    for (const [movimiento, esperado] of [
      ['reduce', 0],
      ['no-preference', 1],
    ] as const) {
      const contexto = await browser.newContext({ reducedMotion: movimiento });
      const page = await contexto.newPage();
      await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 204 }));
      await page.route('https://datos-prueba.invalid/**', (r) => r.fulfill({ json: [] }));
      await page.goto('./');
      await expect(page.locator('.leaflet-container')).toBeVisible();
      await expect(page.locator('.leaflet-container.leaflet-fade-anim'), movimiento).toHaveCount(
        esperado,
      );
      await expect(page.locator('.leaflet-proxy'), movimiento).toHaveCount(esperado);
      await contexto.close();
    }
  });
});

test.describe('sin incidencias publicadas', () => {
  test.skip(EN_REMOTO, 'requiere la API interceptada');
  test.use({ datos: 'vacia' });

  test('lo indica con texto y no muestra filtros', async ({ page }) => {
    await page.goto('./');
    await expect(recuento(page)).toHaveText('Todavía no hay incidencias publicadas.');
    await expect(page.getByRole('combobox', { name: 'Estado', exact: true })).toHaveCount(0);
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
  });
});

test.describe('error del servidor de datos', () => {
  test.skip(EN_REMOTO, 'requiere la API interceptada');
  test.use({ datos: 'error' });

  test('muestra un aviso accesible y permite reintentar', async ({ page }) => {
    await page.goto('./');
    const alerta = page.getByRole('alert').filter({ hasText: 'No se han podido cargar' });
    await expect(alerta).toContainText('No se han podido cargar las incidencias.');
    await expect(alerta).toContainText('(503)');
    // El servidor se recupera: el reintento carga los datos.
    await page.unroute('https://datos-prueba.invalid/rest/v1/rpc/**');
    const { interceptarDatos } = await import('./fixtures');
    await interceptarDatos(page, 'lista');
    await alerta.getByRole('button', { name: 'Volver a intentarlo' }).click();
    await expect(recuento(page)).toHaveText(`${TOTAL_PRUEBA} incidencias publicadas.`);
  });
});
