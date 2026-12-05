import { expect, test } from './fixtures';

/**
 * Textos públicos (F5, GSB-083 y GSB-089): no se afirma la conformidad con WCAG, no se inventan
 * datos legales (NIF, domicilio…) y los plazos de conservación se presentan como provisionales.
 */
const PAGINAS = [
  './',
  'proyecto/',
  'como-participar/',
  'accesibilidad/',
  'privacidad/',
  'normas/',
  'aviso-legal/',
  'comunicar/',
];

/** Afirmaciones de conformidad que no se pueden hacer sin la auditoría completa (RF-17). */
const CONFORMIDAD =
  /(cumple(n|mos)? (con |el |las )?(nivel |pautas )?(WCAG|AA)|es (plenamente |totalmente |parcialmente )?conforme|conformidad (total|plena|parcial)|accesibilidad certificada)/i;
/** Formatos de NIF/CIF/NIE españoles. */
const NIF = /\b([ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]|\d{8}[A-HJ-NP-TV-Z]|[XYZ]\d{7}[A-Z])\b/;

for (const ruta of PAGINAS) {
  test(`sin afirmaciones de conformidad WCAG ni NIF: ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    const texto = await page.locator('body').innerText();
    expect(texto).not.toMatch(CONFORMIDAD);
    expect(texto).not.toMatch(NIF);
  });
}

test('el pie enlaza las normas, la privacidad y el aviso legal', async ({ page }) => {
  await page.goto('./');
  const pie = page.getByRole('navigation', { name: 'Pie de página' });
  await pie.getByRole('link', { name: 'Normas de publicación' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Normas de publicación y moderación' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Pie de página' })
    .getByRole('link', { name: 'Aviso legal' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Aviso legal' })).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: 'Pie de página' })
      .getByRole('link', { name: 'Privacidad' }),
  ).toBeVisible();
});

test('el aviso legal marca como pendientes los datos que no ha dado VXG', async ({ page }) => {
  await page.goto('aviso-legal/');
  for (const dato of ['Forma jurídica', 'NIF', 'Domicilio']) {
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: `${dato}:` })
        .getByTestId('pendiente-vxg'),
    ).toHaveText('pendiente de confirmar por VXG');
  }
});

test('privacidad: plazos provisionales, sin borrado automático y supresión por correo', async ({
  page,
}) => {
  await page.goto('privacidad/');
  const plazos = page.getByRole('region', { name: 'Cuánto tiempo se conservan' });
  await expect(plazos).toContainText('provisionales');
  await expect(plazos).toContainText('El borrado automático aún no está activo');
  await expect(plazos).toContainText('pedir en cualquier momento que se borren');
  await expect(plazos).not.toContainText(/se borrar[áa]n? \d+ días/);
  const responsable = page.getByRole('region', { name: 'Responsable del tratamiento' });
  await expect(responsable.getByTestId('pendiente-vxg').first()).toBeVisible();
  await expect(page.getByRole('region', { name: /Cookies/ })).toContainText('no instala cookies');
});

test('el formulario no promete un borrado a plazo fijo', async ({ page }) => {
  await page.goto('comunicar/');
  const ayuda = page.locator('#ayuda-consentimiento');
  await expect(ayuda).toContainText('pendiente de aprobación');
  await expect(ayuda).toContainText('el borrado automático aún no está activo');
  await expect(ayuda).toContainText('pedir que se borre tu correo');
  await expect(page.locator('form')).not.toContainText(/se borrará/);
});
