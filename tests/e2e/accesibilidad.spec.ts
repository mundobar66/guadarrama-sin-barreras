import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

/**
 * Comprobaciones automáticas con axe-core. Detectan solo una parte de los problemas
 * de accesibilidad: NO sustituyen a la auditoría manual WCAG 2.2 AA.
 */
const paginas = [
  { ruta: './', titulo: 'Guadarrama sin barreras' },
  { ruta: 'proyecto/', titulo: 'El proyecto' },
  { ruta: 'como-participar/', titulo: 'Cómo participar' },
  { ruta: 'accesibilidad/', titulo: 'Accesibilidad' },
  { ruta: 'privacidad/', titulo: 'Información de privacidad' },
  { ruta: 'normas/', titulo: 'Normas de publicación y moderación' },
  { ruta: 'aviso-legal/', titulo: 'Aviso legal' },
  { ruta: 'comunicar/', titulo: 'Comunicar un problema de accesibilidad' },
  { ruta: 'gestion/', titulo: 'Panel de moderación' },
  { ruta: 'gestion/activar/', titulo: 'Activar la cuenta del equipo' },
];

const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const { ruta, titulo } of paginas) {
  test(`axe sin infracciones WCAG A/AA: ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    const resultado = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
    expect(resultado.violations, JSON.stringify(resultado.violations, null, 2)).toEqual([]);
  });
}

test('axe con el menú móvil abierto', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'solo en móvil');
  await page.goto('./');
  await page.getByRole('button', { name: 'Menú' }).click();
  const resultado = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
  expect(resultado.violations, JSON.stringify(resultado.violations, null, 2)).toEqual([]);
});

test('axe en la página 404', async ({ page }) => {
  const respuesta = await page.goto('no-existe/');
  expect(respuesta?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeVisible();
  const resultado = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
  expect(resultado.violations, JSON.stringify(resultado.violations, null, 2)).toEqual([]);
});
