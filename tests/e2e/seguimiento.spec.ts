import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { EN_REMOTO, expect, test, URL_DATOS } from './fixtures';

/**
 * Página «Consultar mi incidencia» (/seguimiento/, GSB-095). API SIMULADA con datos de PRUEBA.
 * Se comprueba también la privacidad: el código privado no aparece en la URL, ni en el
 * almacenamiento del navegador, ni en el resultado.
 */
const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CODIGO = '01HZZZPRVEBA0000000000000Z'; // ficticio
const FILA = {
  codigo_publico: 'GSB-2026-000042',
  estado: 'pendiente_revision',
  recibida_en: '2026-12-05T10:00:00Z',
  actualizada_en: '2026-12-05T11:00:00Z',
  visible_en_el_mapa: false,
};

/** Simula api.consultar_seguimiento y guarda los cuerpos recibidos. */
async function simular(
  page: Page,
  responder: (codigo: string) => { status?: number; json: unknown },
) {
  const cuerpos: string[] = [];
  const urls: string[] = [];
  await page.route(`${URL_DATOS}/rest/v1/rpc/consultar_seguimiento`, (route) => {
    const req = route.request();
    cuerpos.push(req.postData() ?? '');
    urls.push(req.url());
    const r = responder(String(req.postDataJSON()?.p_codigo ?? ''));
    return route.fulfill({ status: r.status ?? 200, json: r.json });
  });
  return { cuerpos, urls };
}

async function consultar(page: Page, codigo: string) {
  await page.getByLabel('Código privado de seguimiento').fill(codigo);
  await page.getByRole('button', { name: 'Consultar incidencia' }).click();
}

test('menú: enlace «Consultar mi incidencia» y página con un solo h1', async ({
  page,
  isMobile,
}) => {
  await page.goto('./');
  if (isMobile) await page.getByRole('button', { name: /Menú/ }).click();
  await page.getByRole('link', { name: 'Consultar mi incidencia' }).first().click();
  await expect(page).toHaveURL(/\/seguimiento\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consultar mi incidencia');
  await expect(page.locator('h1')).toHaveCount(1);
});

test('sin JavaScript el campo no se envía en la URL (no tiene atributo name)', async ({ page }) => {
  await page.goto('seguimiento/');
  await expect(page.getByLabel('Código privado de seguimiento')).not.toHaveAttribute('name', /.*/);
  await expect(page.getByLabel('Código privado de seguimiento')).toHaveAttribute(
    'autocomplete',
    'off',
  );
});

test.describe('consulta con la API simulada', () => {
  test.skip(EN_REMOTO, 'Simula la API: solo contra la exportación de pruebas.');

  test('encontrada: muestra estado y fechas, sin datos personales; el código no queda en URL ni almacenamiento', async ({
    page,
  }) => {
    const { cuerpos, urls } = await simular(page, (c) =>
      c === CODIGO
        ? { json: [{ ...FILA, contacto_email: 'nadie@ejemplo.invalid' }] }
        : { json: [] },
    );
    await page.goto('seguimiento/');
    // Con separadores y minúsculas, como lo pegaría una persona.
    await consultar(page, `${CODIGO.slice(0, 13).toLowerCase()} ${CODIGO.slice(13)}`);

    const resultado = page.getByTestId('seguimiento-resultado');
    await expect(resultado).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Incidencia GSB-2026-000042' })).toBeFocused();
    await expect(page.getByTestId('seguimiento-estado')).toContainText(
      'Recibida, pendiente de revisión',
    );
    await expect(resultado).toContainText('¿Aparece en el mapa?');
    await expect(resultado).not.toContainText('ejemplo.invalid');
    await expect(resultado.getByRole('link', { name: /Ver la ficha pública/ })).toHaveCount(0);

    // Privacidad del código.
    expect(cuerpos).toEqual([JSON.stringify({ p_codigo: CODIGO })]);
    expect(urls.every((u) => !u.includes(CODIGO))).toBe(true);
    expect(page.url()).not.toContain(CODIGO);
    expect(page.url()).not.toMatch(/\?/);
    await expect(page.getByLabel('Código privado de seguimiento')).toHaveValue('');
    const almacenado = await page.evaluate(
      () => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie,
    );
    expect(almacenado).not.toContain(CODIGO);
    expect(await page.locator('body').innerText()).not.toContain(CODIGO);
  });

  test('publicada: enlaza la ficha pública', async ({ page }) => {
    await simular(page, () => ({
      json: [
        {
          ...FILA,
          codigo_publico: 'GSB-2026-000007',
          estado: 'publicada',
          visible_en_el_mapa: true,
        },
      ],
    }));
    await page.goto('seguimiento/');
    await consultar(page, CODIGO);
    const enlace = page.getByRole('link', { name: 'Ver la ficha pública de GSB-2026-000007' });
    await expect(enlace).toHaveAttribute('href', /incidencia\/\?id=GSB-2026-000007/);
  });

  test('rechazada: lo explica y enlaza las normas', async ({ page }) => {
    await simular(page, () => ({ json: [{ ...FILA, estado: 'rechazada' }] }));
    await page.goto('seguimiento/');
    await consultar(page, CODIGO);
    await expect(page.getByTestId('seguimiento-estado')).toContainText('No publicada');
    await expect(
      page
        .getByTestId('seguimiento-resultado')
        .getByRole('link', { name: 'normas de publicación' }),
    ).toBeVisible();
  });

  test('formato incorrecto: mensaje claro y NINGUNA petición al servidor', async ({ page }) => {
    const { cuerpos } = await simular(page, () => ({ json: [] }));
    await page.goto('seguimiento/');
    await consultar(page, 'ABC123');
    await expect(page.getByTestId('seguimiento-error')).toContainText('26 letras y números');
    await expect(
      page.getByRole('heading', { name: 'No se ha podido mostrar el estado' }),
    ).toBeFocused();
    expect(cuerpos).toHaveLength(0);
  });

  test('no encontrada: mensaje neutro; tras 3 fallos, pausa local', async ({ page }) => {
    const { cuerpos } = await simular(page, () => ({ json: [] }));
    await page.goto('seguimiento/');
    for (let i = 0; i < 3; i++) {
      await consultar(page, CODIGO);
      await expect(page.getByTestId('seguimiento-error')).toContainText(
        'No hemos encontrado ninguna incidencia con ese código',
      );
    }
    await expect(page.getByRole('button', { name: 'Consultar incidencia' })).toBeDisabled();
    await expect(page.getByRole('status')).toContainText('espera');
    expect(cuerpos).toHaveLength(3);
  });

  test('límite del servidor (GS429): mensaje en español, sin detalles técnicos', async ({
    page,
  }) => {
    await simular(page, () => ({
      status: 400,
      json: { code: 'GS429', message: 'Demasiados intentos. Inténtalo de nuevo más tarde.' },
    }));
    await page.goto('seguimiento/');
    await consultar(page, CODIGO);
    const error = page.getByTestId('seguimiento-error');
    await expect(error).toContainText('demasiadas consultas fallidas');
    await expect(error).not.toContainText('GS429');
  });

  test('error del servidor: mensaje genérico', async ({ page }) => {
    await simular(page, () => ({
      status: 500,
      json: { code: 'XX000', message: 'detalle interno' },
    }));
    await page.goto('seguimiento/');
    await consultar(page, CODIGO);
    const error = page.getByTestId('seguimiento-error');
    await expect(error).toContainText('Inténtalo más tarde');
    await expect(error).not.toContainText('detalle interno');
  });

  test('axe sin infracciones: vacía, con resultado y con error', async ({ page }) => {
    let n = 0;
    await simular(page, () => (n++ === 0 ? { json: [FILA] } : { json: [] }));
    await page.goto('seguimiento/');
    const analizar = async () =>
      expect(
        (await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze()).violations,
      ).toEqual([]);
    await analizar();
    await consultar(page, CODIGO);
    await expect(page.getByTestId('seguimiento-resultado')).toBeVisible();
    await analizar();
    await consultar(page, CODIGO);
    await expect(page.getByTestId('seguimiento-error')).toBeVisible();
    await analizar();
  });

  test('móvil a 390 px y 320 px: sin desbordamiento horizontal', async ({ page }) => {
    await simular(page, () => ({ json: [FILA] }));
    for (const ancho of [390, 320]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto('seguimiento/');
      await consultar(page, CODIGO);
      await expect(page.getByTestId('seguimiento-resultado')).toBeVisible();
      const desborda = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(desborda).toBe(false);
    }
  });
});

test('GSB-219: botones de acción en la portada y en el seguimiento', async ({ page }) => {
  await page.goto('./');
  const portada = page.getByTestId('acciones-portada');
  await expect(portada.getByRole('link', { name: 'Comunicar un problema' })).toHaveClass(/boton/);
  await expect(portada.getByRole('link', { name: 'Consultar mi incidencia' })).toHaveClass(/boton/);
  await page.goto('seguimiento/');
  const acciones = page.getByTestId('acciones-seguimiento');
  await expect(acciones.getByRole('link', { name: 'Comunicar un problema' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Consultar incidencia' })).toBeVisible();
  // La compilación de pruebas activa la recuperación; en la web publicada no se anuncia mientras
  // no exista la variable GSB_RECUPERACION = activada (ADR-0025).
  const recuperar = acciones.getByRole('link', { name: 'Recuperar mis incidencias' });
  if (EN_REMOTO) await expect(recuperar).toHaveCount(0);
  else await expect(recuperar).toHaveClass(/boton/);
});
