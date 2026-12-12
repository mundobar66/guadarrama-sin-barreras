import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Textos públicos (F5, GSB-083, GSB-089 y GSB-106): no se afirma la conformidad con WCAG, no se
 * inventan datos legales (el único NIF admitido es el facilitado por la dirección en GSB-106) y los
 * plazos de conservación se presentan como aprobados por VXG (VXG-GSB-001), sin borrado automático.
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
const NIF = /\b([ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]|\d{8}[A-HJ-NP-TV-Z]|[XYZ]\d{7}[A-Z])\b/g;
/** NIF de VXG facilitado por la dirección (GSB-106). Cualquier otro sería inventado. */
const NIF_AUTORIZADO = 'G88307038';

for (const ruta of PAGINAS) {
  test(`sin afirmaciones de conformidad WCAG ni NIF ajenos: ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    const texto = await page.locator('body').innerText();
    expect(texto).not.toMatch(CONFORMIDAD);
    for (const nif of texto.match(NIF) ?? []) expect(nif).toBe(NIF_AUTORIZADO);
  });
}

test('el pie enlaza las normas, la privacidad y el aviso legal', async ({ page }) => {
  await page.goto('./');
  const pie = page.getByRole('navigation', { name: 'Pie de página' });
  await pie.getByRole('link', { name: 'Normas de publicación' }).click();
  await page.waitForURL(/\/normas\/$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Normas de publicación y moderación' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Pie de página' })
    .getByRole('link', { name: 'Aviso legal' })
    .click();
  await page.waitForURL(/\/aviso-legal\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Aviso legal' })).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: 'Pie de página' })
      .getByRole('link', { name: 'Privacidad' }),
  ).toBeVisible();
});

test('el aviso legal muestra los datos facilitados y marca como pendiente lo que falta', async ({
  page,
}) => {
  await page.goto('aviso-legal/');
  const dato = (n: string) =>
    page
      .getByRole('listitem')
      .filter({ hasText: `${n}:` })
      .first();
  await expect(dato('Forma jurídica')).toContainText('Partido político');
  await expect(dato('NIF')).toContainText(NIF_AUTORIZADO);
  await expect(dato('Domicilio')).toContainText('28440 Guadarrama');
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: 'Datos de inscripción' })
      .getByTestId('pendiente-vxg'),
  ).toBeVisible();
});

/** Información por capas: abre un apartado plegado de la información de privacidad. */
async function abrir(page: Page, id: string) {
  const d = page.getByTestId(`desplegable-${id}`);
  await d.locator('summary').click();
  await expect(d).toHaveAttribute('open', '');
}

test('privacidad: región de los datos y separación de la actividad política', async ({ page }) => {
  await page.goto('privacidad/');
  await abrir(page, 'p-terceros');
  await abrir(page, 'p-separacion');
  await expect(page.getByRole('region', { name: /Proveedores técnicos/ })).toContainText(
    'eu-central-1 (Fráncfort, Alemania)',
  );
  const separacion = page.getByRole('region', {
    name: 'Separación de cualquier actividad política',
  });
  await expect(separacion).toContainText('No los usa para fines electorales');
  await expect(separacion).toContainText('no supone afiliación');
});

test('privacidad: plazos aprobados por VXG, sin borrado automático y supresión por correo', async ({
  page,
}) => {
  await page.goto('privacidad/');
  await abrir(page, 'p-plazos');
  await abrir(page, 'p-cookies');
  const plazos = page.getByRole('region', { name: 'Cuánto tiempo se conservan' });
  await expect(plazos).toContainText(
    /Los plazos de conservación los aprobó .+ el 6 de diciembre de 2026/,
  );
  await expect(plazos).toContainText('hasta 365 días después de cerrar la incidencia');
  await expect(plazos).toContainText('Registro de acciones del equipo de moderación: 3 años');
  await expect(plazos).not.toContainText('provisional');
  await expect(plazos).toContainText(
    'El borrado automático de los datos de contacto, las fotos rechazadas y las incidencias no publicadas aún no está activo',
  );
  // GSB-148: la limpieza técnica diaria (huellas e intentos de seguimiento) sí está activa.
  await expect(plazos).toContainText(
    'La limpieza diaria de los registros técnicos de seguridad sí está activa',
  );
  await expect(plazos).toContainText('7 días; se borra automáticamente cada día');
  await expect(plazos).not.toContainText('tampoco está activo');
  await expect(plazos).toContainText('pedir en cualquier momento que se borren');
  await expect(plazos).not.toContainText(/se borrar[áa]n? \d+ días/);
  const responsable = page.getByRole('region', { name: 'Responsable del tratamiento' });
  await expect(responsable.getByTestId('pendiente-vxg').first()).toBeVisible();
  await expect(page.getByRole('region', { name: /Cookies/ })).toContainText('no instala cookies');
});

test('el formulario no promete un borrado a plazo fijo', async ({ page }) => {
  await page.goto('comunicar/');
  const ayuda = page.locator('#ayuda-consentimiento');
  await expect(ayuda).toContainText(
    /Plazo de conservación aprobado por .+: 365 días después de cerrar la incidencia/,
  );
  await expect(ayuda).toContainText('el borrado automático de tu correo aún no está activo');
  await expect(ayuda).toContainText('pedir que se borre tu correo');
  await expect(page.locator('form')).not.toContainText(/se borrará/);
});

test('privacidad: copias cifradas en GitHub, 90 días y clave privada solo de VXG (GSB-204)', async ({
  page,
}) => {
  await page.goto('privacidad/');
  const copias = page.getByTestId('privacidad-copias');
  // Las copias siguen SIN ACTIVAR (P-41): el texto no puede decir que ya se hacen.
  await expect(copias).toContainText('por ahora no se hacen');
  await expect(copias).toContainText('cifrada antes de salir de Supabase');
  await expect(copias).toContainText('90 días');
  await expect(copias).toContainText('exclusivamente VXG');
  await expect(copias).not.toContainText('desde el');
});
