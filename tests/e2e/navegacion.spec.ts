import { EN_REMOTO, RUTA_BASE_RE, expect, test } from './fixtures';

test('el idioma del documento es español', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('puesta en servicio: sin franja de desarrollo y la portada se puede indexar', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.getByTestId('aviso-desarrollo')).toHaveCount(0);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
});

test('web publicada: recepción abierta con las bases jurídicas en vigor (GSB-118)', async ({
  page,
}) => {
  // Solo comprueba que el formulario se muestra: NUNCA envía nada (sin incidencias ficticias).
  test.skip(!EN_REMOTO, 'la compilación de pruebas inyecta bases jurídicas ficticias');
  await page.goto('comunicar/');
  await expect(page.getByTestId('comunicar-no-disponible')).toHaveCount(0);
  await expect(page.locator('form')).toHaveCount(1);
  await page.goto('privacidad/');
  // GSB-219: el detalle está en un desplegable; se abre antes de comprobarlo.
  const desplegable = page.getByTestId('desplegable-p-finalidad');
  await desplegable.locator('summary').click();
  await expect(desplegable).toHaveAttribute('open', '');
  const finalidad = page.getByRole('region', { name: 'Para qué se usan y con qué base jurídica' });
  await expect(finalidad).toContainText('artículo 6.1.f del RGPD');
  await expect(finalidad).toContainText('considerando 49');
  await expect(finalidad.getByTestId('pendiente-vxg')).toHaveCount(0);
});

test('aviso legal con la identificación del titular (GSB-106)', async ({ page }) => {
  await page.goto('aviso-legal/');
  const main = page.getByRole('main');
  for (const dato of [
    'Vecinos por Guadarrama',
    'Partido político',
    'G88307038',
    '28440 Guadarrama',
  ]) {
    await expect(main).toContainText(dato);
  }
  await expect(main).not.toContainText('Contenido provisional');
});

test('muestra el logotipo oficial en la cabecera y en el pie, y el mapa', async ({ page }) => {
  await page.goto('./');
  for (const zona of ['banner', 'contentinfo'] as const) {
    const logo = page.getByRole(zona).getByRole('img', { name: /Vecinos por Guadarrama/ });
    await expect(logo).toBeVisible();
    expect(
      await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
    ).toBe(true);
  }
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'Mapa de problemas de accesibilidad de Guadarrama',
    }),
  ).toBeVisible();
  await expect(page.getByTestId('mapa-leaflet')).toBeVisible();
});

test('el favicon y el icono de Apple existen bajo la ruta base', async ({ page, request }) => {
  await page.goto('./');
  const hrefs = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((ls) => ls.map((l) => l.getAttribute('href')!));
  expect(hrefs.length).toBeGreaterThanOrEqual(2);
  for (const href of hrefs) {
    expect(href).toMatch(new RegExp(`^${RUTA_BASE_RE}/`));
    const r = await request.get(new URL(href, page.url()).toString());
    expect(r.status(), href).toBe(200);
  }
});

test('los recursos se sirven bajo la ruta base', async ({ page }) => {
  const fallidas: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400) fallidas.push(`${r.status()} ${r.url()}`);
  });
  await page.goto('./');
  await page.waitForLoadState('networkidle');
  const hojas = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((ls) => ls.map((l) => l.getAttribute('href')));
  expect(hojas.length).toBeGreaterThan(0);
  for (const href of hojas) expect(href).toMatch(new RegExp(`^${RUTA_BASE_RE}/_next/`));
  expect(fallidas).toEqual([]);
});

test('el enlace de salto lleva al contenido principal', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Tab');
  const salto = page.getByRole('link', { name: 'Saltar al contenido principal' });
  await expect(salto).toBeFocused();
  await expect(salto).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#contenido')).toBeFocused();
});

test('la navegación lleva a cada página y marca la actual', async ({ page, isMobile }) => {
  await page.goto('./');
  if (isMobile) await page.getByRole('button', { name: 'Menú' }).click();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'El proyecto' }).click();
  await expect(page).toHaveURL(new RegExp(`${RUTA_BASE_RE}/proyecto/$`));
  await expect(page.getByRole('heading', { level: 1, name: 'El proyecto' })).toBeVisible();
  if (isMobile) {
    await expect(page.getByRole('button', { name: 'Menú' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await page.getByRole('button', { name: 'Menú' }).click();
  }
  await expect(nav.getByRole('link', { name: 'El proyecto' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('menú móvil: se abre, se cierra con Escape y devuelve el foco', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'solo en móvil');
  await page.goto('./');
  const boton = page.getByRole('button', { name: 'Menú' });
  const enlaceInicio = page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Inicio' });
  await expect(enlaceInicio).toBeHidden();
  await boton.click();
  await expect(boton).toHaveAttribute('aria-expanded', 'true');
  await expect(enlaceInicio).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(boton).toHaveAttribute('aria-expanded', 'false');
  await expect(boton).toBeFocused();
  await expect(enlaceInicio).toBeHidden();
});

test('escritorio: la navegación está visible sin botón de menú', async ({ page, isMobile }) => {
  test.skip(isMobile, 'solo en escritorio');
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Menú' })).toBeHidden();
  await expect(
    page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Inicio' }),
  ).toBeVisible();
});

for (const ancho of [320, 800, 1024]) {
  test(`sin desbordamiento horizontal a ${ancho} px (WCAG 1.4.10)`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 700 });
    for (const ruta of [
      './',
      'proyecto/',
      'accesibilidad/',
      'privacidad/',
      'normas/',
      'incidencia/?id=GSB-2026-000007',
    ]) {
      await page.goto(ruta);
      // Ningún elemento visible de la cabecera puede salirse del viewport.
      const fuera = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('header *')]
          .filter((el) => el.offsetParent !== null)
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5)
          .map((el) => el.textContent?.trim() || el.tagName),
      );
      expect(fuera, ruta).toEqual([]);
      const desborde = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(desborde, ruta).toBeLessThanOrEqual(0);
    }
  });
}

test('los objetivos interactivos miden al menos 24×24 px (WCAG 2.5.8)', async ({ page }) => {
  await page.goto('./');
  const pequenos = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('header a, header button, nav a, nav button')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ texto: el.textContent?.trim(), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 24 || r.height < 24)
      .map(({ texto, r }) => `${texto}: ${Math.round(r.width)}×${Math.round(r.height)}`),
  );
  expect(pequenos).toEqual([]);
});
