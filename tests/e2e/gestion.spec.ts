import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { EN_REMOTO, URL_DATOS, expect, test } from './fixtures';

/**
 * Acceso del equipo de moderación (GSB-065): activación por invitación, recuperación de la
 * contraseña y segundo factor. Supabase Auth se SIMULA interceptando `datos-prueba.invalid`:
 * cuenta, tokens y contraseñas son FICTICIOS y nunca salen del navegador de pruebas.
 */
const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CORREO = 'prueba-moderacion@ejemplo.invalid';
const HASH_VALIDO = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5';
const HASH_CADUCADO = 'f0e1d2c3b4a5968778695a4b3c2d1e0ff0e1d2c3b4a5968778695a4b';
const CLAVE_PRUEBA = 'frase de prueba e2e no real';
const FACTOR = '00000000-0000-4000-8000-0000000000f1';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(aal: 'aal1' | 'aal2') {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: '00000000-0000-4000-8000-000000000001',
    email: CORREO,
    aal,
    amr: [{ method: 'otp', timestamp: exp - 3600 }],
    exp,
    session_id: '00000000-0000-4000-8000-0000000000aa',
    role: 'authenticated',
  })}.firma-de-prueba`;
}

type Opciones = { conTotp?: boolean; recover?: number };
type Llamada = { metodo: string; ruta: string; cuerpo: Record<string, unknown>; url: string };

async function simularAuth(page: Page, { conTotp = false, recover = 200 }: Opciones = {}) {
  const llamadas: Llamada[] = [];
  const factores = conTotp
    ? [{ id: FACTOR, factor_type: 'totp', status: 'verified', friendly_name: 'gsb-prueba' }]
    : [];
  const usuario = {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: CORREO,
    app_metadata: {},
    user_metadata: {},
    factors: factores,
    created_at: '2026-12-01T00:00:00Z',
  };
  const sesion = (aal: 'aal1' | 'aal2') => ({
    access_token: jwt(aal),
    refresh_token: `refresco-${aal}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: usuario,
  });

  await page.route(`${URL_DATOS}/auth/v1/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const ruta = url.pathname.replace('/auth/v1', '');
    let cuerpo: Record<string, unknown> = {};
    try {
      cuerpo = req.postDataJSON() ?? {};
    } catch {
      /* sin cuerpo */
    }
    llamadas.push({ metodo: req.method(), ruta, cuerpo, url: req.url() });

    if (ruta === '/verify' && req.method() === 'POST') {
      if (cuerpo.token_hash === HASH_VALIDO) return route.fulfill({ json: sesion('aal1') });
      return route.fulfill({
        status: 403,
        json: { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' },
      });
    }
    if (ruta === '/user' && req.method() === 'GET') return route.fulfill({ json: usuario });
    if (ruta === '/user' && req.method() === 'PUT') return route.fulfill({ json: usuario });
    if (ruta === `/factors/${FACTOR}/challenge`) {
      return route.fulfill({
        json: { id: 'reto-prueba', type: 'totp', expires_at: Date.now() / 1000 + 300 },
      });
    }
    if (ruta === `/factors/${FACTOR}/verify`) {
      if (cuerpo.code !== '123456') {
        return route.fulfill({
          status: 422,
          json: { code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code' },
        });
      }
      return route.fulfill({ json: sesion('aal2') });
    }
    if (ruta === '/logout') return route.fulfill({ status: 204, body: '' });
    if (ruta === '/recover') {
      return recover === 200
        ? route.fulfill({ json: {} })
        : route.fulfill({
            status: recover,
            json: { code: recover, error_code: 'over_email_send_rate_limit', msg: 'rate limit' },
          });
    }
    return route.fulfill({ status: 404, json: { msg: 'no simulado' } });
  });
  return llamadas;
}

/** Alertas de la página (excluye el anunciador de rutas de Next.js, que también es `alert`). */
const alerta = (page: Page) => page.locator('#contenido').getByRole('alert');

async function axeSinInfracciones(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 2)).toEqual([]);
}

test.describe('activación y recuperación de la cuenta del equipo', () => {
  test.skip(EN_REMOTO, 'requiere Supabase Auth simulado (compilación de pruebas)');

  test('invitación: el enlace no se consume al abrir la página y se elige la contraseña', async ({
    page,
  }) => {
    const llamadas = await simularAuth(page);
    await page.goto(`gestion/activar/?token_hash=${HASH_VALIDO}&type=invite`);

    await expect(page.getByRole('heading', { level: 2, name: 'Activar tu cuenta' })).toBeVisible();
    // El token desaparece de la barra de direcciones y no se ha enviado nada todavía.
    await expect(page).toHaveURL(/\/gestion\/activar\/$/);
    expect(llamadas).toEqual([]);
    await axeSinInfracciones(page);

    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Elige tu contraseña' })).toBeVisible();
    const verify = llamadas.find((l) => l.ruta === '/verify');
    expect(verify?.cuerpo).toMatchObject({ token_hash: HASH_VALIDO, type: 'invite' });
    await expect(page.getByLabel('Cuenta')).toHaveValue(CORREO);
    await axeSinInfracciones(page);

    const clave = page.getByLabel('Contraseña nueva', { exact: true });
    const repetida = page.getByLabel('Repite la contraseña nueva');
    const guardar = page.getByRole('button', { name: 'Guardar la contraseña' });

    await clave.fill('corta');
    await repetida.fill('corta');
    await guardar.click();
    await expect(alerta(page)).toHaveText(/al menos 12 caracteres/);

    await clave.fill(CLAVE_PRUEBA);
    await repetida.fill(`${CLAVE_PRUEBA}x`);
    await guardar.click();
    await expect(alerta(page)).toHaveText(/no coinciden/);
    expect(llamadas.some((l) => l.metodo === 'PUT')).toBe(false);

    await page.getByLabel('Mostrar las contraseñas').check();
    await expect(clave).toHaveAttribute('type', 'text');

    await repetida.fill(CLAVE_PRUEBA);
    await guardar.click();

    // Se guarda, se cierra la sesión del enlace y se vuelve al panel para entrar con TOTP.
    await expect(page).toHaveURL(/\/gestion\/$/);
    await expect(page.getByRole('status').filter({ hasText: 'Contraseña guardada' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Acceso del equipo de moderación' }),
    ).toBeVisible();
    const put = llamadas.find((l) => l.metodo === 'PUT' && l.ruta === '/user');
    expect(put?.cuerpo.password).toBe(CLAVE_PRUEBA);
    expect(llamadas.some((l) => l.ruta === '/logout')).toBe(true);
    // La sesión del enlace no queda guardada para el panel.
    expect(await page.evaluate(() => sessionStorage.getItem('gsb-gestion'))).toBeNull();
    await axeSinInfracciones(page);
  });

  test('enlace caducado o ya usado: mensaje claro y camino para pedir otro', async ({ page }) => {
    await simularAuth(page);
    await page.goto(`gestion/activar/?token_hash=${HASH_CADUCADO}&type=invite`);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'No se puede usar este enlace' })).toBeVisible();
    await expect(alerta(page)).toHaveText(/caducado o ya se ha usado/);
    await expect(page.getByRole('link', { name: 'Ir al panel de moderación' })).toBeVisible();
    await axeSinInfracciones(page);
  });

  test('tipo de enlace no admitido: no se envía nada a Supabase', async ({ page }) => {
    const llamadas = await simularAuth(page);
    await page.goto(`gestion/activar/?token_hash=${HASH_VALIDO}&type=magiclink`);
    await expect(page.getByRole('heading', { name: 'No se puede usar este enlace' })).toBeVisible();
    expect(llamadas).toEqual([]);
  });

  test('sin enlace: explica de dónde se abre la página', async ({ page }) => {
    await simularAuth(page);
    await page.goto('gestion/activar/');
    await expect(page.getByRole('heading', { name: 'Falta el enlace del correo' })).toBeVisible();
    await axeSinInfracciones(page);
  });

  test('enlace antiguo que llega a la portada: se reenvía a la activación', async ({ page }) => {
    const llamadas = await simularAuth(page);
    await page.goto(
      `./#access_token=${jwt('aal1')}&expires_in=3600&refresh_token=refresco-antiguo&token_type=bearer&type=invite`,
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Activar tu cuenta' })).toBeVisible();
    await expect(page).toHaveURL(/\/gestion\/activar\/$/);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Elige tu contraseña' })).toBeVisible();
    expect(llamadas.some((l) => l.ruta === '/verify')).toBe(false);
  });

  test('error de Supabase que llega a la portada: se explica en la activación', async ({
    page,
  }) => {
    await simularAuth(page);
    await page.goto(
      './#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
    );
    await expect(page.getByRole('heading', { name: 'No se puede usar este enlace' })).toBeVisible();
    await expect(page).toHaveURL(/\/gestion\/activar\/$/);
  });

  test('recuperación con segundo factor: exige el código TOTP antes de cambiar la contraseña', async ({
    page,
  }) => {
    const llamadas = await simularAuth(page, { conTotp: true });
    await page.goto(`gestion/activar/?token_hash=${HASH_VALIDO}&type=recovery`);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Crear una contraseña nueva' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
    await axeSinInfracciones(page);
    await page.getByLabel('Código de 6 cifras').fill('000000');
    await page.getByRole('button', { name: 'Verificar' }).click();
    await expect(alerta(page)).toHaveText(/no es válido/);
    expect(llamadas.some((l) => l.metodo === 'PUT')).toBe(false);

    await page.getByLabel('Código de 6 cifras').fill('123 456');
    await page.getByRole('button', { name: 'Verificar' }).click();
    await expect(page.getByRole('heading', { name: 'Elige tu contraseña' })).toBeVisible();

    await page.getByLabel('Contraseña nueva', { exact: true }).fill(CLAVE_PRUEBA);
    await page.getByLabel('Repite la contraseña nueva').fill(CLAVE_PRUEBA);
    await page.getByRole('button', { name: 'Guardar la contraseña' }).click();
    await expect(page).toHaveURL(/\/gestion\/$/);
    expect(llamadas.filter((l) => l.metodo === 'PUT')).toHaveLength(1);
  });

  test('panel: pedir el enlace da siempre la misma respuesta y apunta a la activación', async ({
    page,
  }) => {
    const llamadas = await simularAuth(page);
    await page.goto('gestion/');
    await page
      .getByRole('button', { name: '¿Has olvidado la contraseña o no la has creado todavía?' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Crear o restablecer la contraseña' }),
    ).toBeVisible();
    await axeSinInfracciones(page);

    await page.getByLabel('Correo electrónico').fill(CORREO);
    await page.getByRole('button', { name: 'Enviar el enlace' }).click();
    await expect(page.getByRole('status')).toHaveText(/^Si ese correo pertenece/);

    const recover = llamadas.find((l) => l.ruta === '/recover');
    expect(recover?.cuerpo.email).toBe(CORREO);
    const destino = new URL(recover!.url).searchParams.get('redirect_to') ?? '';
    expect(destino).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/guadarrama-sin-barreras\/gestion\/activar\/$/,
    );

    await page.getByRole('button', { name: 'Volver al acceso' }).click();
    await expect(
      page.getByRole('heading', { name: 'Acceso del equipo de moderación' }),
    ).toBeVisible();
  });

  test('panel: el límite de envíos se comunica sin revelar si la cuenta existe', async ({
    page,
  }) => {
    await simularAuth(page, { recover: 429 });
    await page.goto('gestion/');
    await page
      .getByRole('button', { name: '¿Has olvidado la contraseña o no la has creado todavía?' })
      .click();
    await page.getByLabel('Correo electrónico').fill(CORREO);
    await page.getByRole('button', { name: 'Enviar el enlace' }).click();
    await expect(alerta(page)).toHaveText(/demasiadas solicitudes/);
  });
});
