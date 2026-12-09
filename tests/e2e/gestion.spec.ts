import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { EN_REMOTO, URL_DATOS, expect, test, RUTA_BASE_RE } from './fixtures';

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
      new RegExp(`^http://127\\.0\\.0\\.1:\\d+${RUTA_BASE_RE}/gestion/activar/$`),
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

/**
 * Moderación (GSB-073): confirmación explícita antes de publicar (P-30), fotos pendientes al
 * rechazar (P-34) y retirada auditada de una publicación. Sesión aal2, API y almacenamiento
 * SIMULADOS: las incidencias son ficticias y solo existen en el navegador de pruebas.
 */
const INC_PENDIENTE = {
  id: '00000000-0000-4000-8000-0000000000c1',
  codigo_publico: 'GSB-2099-000901',
  estado: 'pendiente_revision',
  titulo: '[PRUEBA] Bordillo sin rebaje ficticio',
  descripcion: 'Incidencia ficticia de prueba automatizada.',
  lat: 40.67,
  lng: -4.01,
  referencia_lugar: 'Lugar ficticio',
  categorias: ['acera'],
  perfiles_afectados: [],
  foto_no_aportada: false,
  motivo_sin_foto: null,
  creada_en: '2099-01-01T10:00:00Z',
};
const INC_PUBLICADA = {
  ...INC_PENDIENTE,
  id: '00000000-0000-4000-8000-0000000000c2',
  codigo_publico: 'GSB-2099-000902',
  estado: 'publicada',
  titulo: '[PRUEBA] Rampa ficticia publicada',
  fotos_pendientes: 0,
};
const FOTO_PENDIENTE = {
  id: '00000000-0000-4000-8000-0000000000d1',
  estado_moderacion: 'pendiente',
  ruta_cuarentena: 'prueba/foto-1.jpg',
  texto_alternativo: null,
  motivo_rechazo: null,
};
const CONTACTO_PRUEBA = {
  nombre: 'Persona ficticia de PRUEBA',
  email: 'contacto-prueba@ejemplo.invalid',
  telefono: null,
  consentimiento_en: '2099-01-01T10:00:00Z',
};
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type Panel = {
  rol?: 'administrador' | 'moderador';
  fotos?: (typeof FOTO_PENDIENTE)[];
  pendientes?: number;
  retirada?: 'ok' | 'sin-migracion';
  contacto?: 'ok' | 'limite';
};

async function simularPanel(page: Page, opciones: Panel = {}) {
  const {
    rol = 'administrador',
    fotos = [],
    pendientes = fotos.length,
    retirada = 'ok',
    contacto = 'ok',
  } = opciones;
  const rpc: { nombre: string; cuerpo: Record<string, unknown> }[] = [];
  const borrados: string[][] = [];
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const usuario = {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: CORREO,
    app_metadata: {},
    user_metadata: {},
    factors: [{ id: FACTOR, factor_type: 'totp', status: 'verified', friendly_name: 'gsb-prueba' }],
    created_at: '2026-12-01T00:00:00Z',
  };
  const sesion = JSON.stringify({
    access_token: jwt('aal2'),
    refresh_token: 'refresco-aal2',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: usuario,
  });
  await page.addInitScript((s) => sessionStorage.setItem('gsb-gestion', s), sesion);

  await page.route(`${URL_DATOS}/auth/v1/**`, (route) => {
    const ruta = new URL(route.request().url()).pathname.replace('/auth/v1', '');
    if (ruta === '/user') return route.fulfill({ json: usuario });
    if (ruta === '/logout') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ status: 404, json: { msg: 'no simulado' } });
  });
  await page.route(`${URL_DATOS}/storage/v1/**`, (route) => {
    const req = route.request();
    if (req.method() === 'DELETE') {
      const cuerpo = req.postDataJSON() as { prefixes: string[] };
      borrados.push(cuerpo.prefixes);
      return route.fulfill({ json: cuerpo.prefixes.map((name) => ({ name })) });
    }
    return route.fulfill({ body: PNG_1X1, contentType: 'image/png' });
  });
  await page.route(`${URL_DATOS}/rest/v1/rpc/**`, (route) => {
    const req = route.request();
    const nombre = new URL(req.url()).pathname.split('/').pop() ?? '';
    let cuerpo: Record<string, unknown> = {};
    try {
      cuerpo = req.postDataJSON() ?? {};
    } catch {
      /* sin cuerpo */
    }
    rpc.push({ nombre, cuerpo });
    switch (nombre) {
      case 'mi_perfil':
        return route.fulfill({ json: [{ rol }] });
      case 'bandeja_moderacion':
        if (cuerpo.p_estado === 'pendiente_revision') {
          return route.fulfill({ json: [{ ...INC_PENDIENTE, fotos_pendientes: pendientes }] });
        }
        return route.fulfill({ json: cuerpo.p_estado === 'publicada' ? [INC_PUBLICADA] : [] });
      case 'fotos_moderacion':
        return route.fulfill({ json: fotos });
      case 'retirar_publicacion':
        if (retirada === 'sin-migracion') {
          return route.fulfill({
            status: 404,
            json: {
              code: 'PGRST202',
              message: 'Could not find the function api.retirar_publicacion',
            },
          });
        }
        return route.fulfill({ json: [{ ruta_publica: 'prueba/publica-1.jpg' }] });
      case 'registrar_actuacion':
      case 'registrar_comprobacion':
        return route.fulfill({ json: '00000000-0000-4000-8000-0000000000e1' });
      case 'ver_contacto':
        if (contacto === 'limite') {
          return route.fulfill({
            status: 400,
            json: { code: 'GS429', message: 'Límite de consultas de datos de contacto alcanzado.' },
          });
        }
        return route.fulfill({ json: [CONTACTO_PRUEBA] });
      default:
        return route.fulfill({ status: 204, body: '' });
    }
  });
  return { rpc, borrados };
}

test.describe('moderación: confirmaciones, fotos y retirada (GSB-073)', () => {
  test.skip(EN_REMOTO, 'Simula la API: solo contra la exportación de pruebas.');

  test('P-30: publicar exige escribir el código de la incidencia', async ({ page }) => {
    const { rpc } = await simularPanel(page);
    await page.goto('gestion/');
    await expect(
      page.getByRole('heading', { name: 'Incidencias pendientes de revisión' }),
    ).toBeVisible();
    await page.getByLabel(/Comentario de la decisión/).fill('Revisada en prueba');
    await page.getByRole('button', { name: /^Publicar sin fotografías/ }).click();

    const grupo = page.getByRole('group', {
      name: `Confirmar la publicación de ${INC_PENDIENTE.codigo_publico}`,
    });
    await expect(grupo).toBeVisible();
    const campo = grupo.getByLabel(
      `Para confirmar, escribe el código ${INC_PENDIENTE.codigo_publico}`,
    );
    await expect(campo).toBeFocused();
    const confirmar = grupo.getByRole('button', { name: 'Confirmar la publicación' });
    await expect(confirmar).toBeDisabled();
    await campo.fill('GSB-2099-000999');
    await expect(confirmar).toBeDisabled();
    await axeSinInfracciones(page);

    // Cancelar no envía nada.
    await grupo.getByRole('button', { name: 'Cancelar' }).click();
    await expect(grupo).toHaveCount(0);
    expect(rpc.some((r) => r.nombre === 'cambiar_estado')).toBe(false);

    await page.getByRole('button', { name: /^Publicar sin fotografías/ }).click();
    await page
      .getByLabel(`Para confirmar, escribe el código ${INC_PENDIENTE.codigo_publico}`)
      .fill(INC_PENDIENTE.codigo_publico.toLowerCase());
    await page.getByRole('button', { name: 'Confirmar la publicación' }).click();
    await expect(page.locator('#contenido')).toContainText(
      `Incidencia ${INC_PENDIENTE.codigo_publico} publicada en el mapa.`,
    );
    const cambio = rpc.find((r) => r.nombre === 'cambiar_estado');
    expect(cambio?.cuerpo).toMatchObject({ p_incidencia: INC_PENDIENTE.id, p_estado: 'publicada' });
    expect(rpc.findIndex((r) => r.nombre === 'marcar_sin_foto')).toBeLessThan(
      rpc.findIndex((r) => r.nombre === 'cambiar_estado'),
    );
  });

  test('P-34: al rechazar, las fotos pendientes se rechazan antes que la incidencia', async ({
    page,
  }) => {
    const { rpc } = await simularPanel(page, { fotos: [FOTO_PENDIENTE] });
    await page.goto('gestion/');
    await expect(page.getByText('Fotografías (0 aprobadas, 1 pendientes)')).toBeVisible();
    // Con una foto pendiente no se puede publicar.
    await page.getByLabel(/Comentario de la decisión/).fill('No es una barrera');
    await expect(page.getByRole('button', { name: /^Publicar/ })).toBeDisabled();

    await page
      .getByRole('button', { name: `Rechazar la incidencia ${INC_PENDIENTE.codigo_publico}` })
      .click();
    await expect(page.locator('#contenido')).toContainText(
      `Incidencia ${INC_PENDIENTE.codigo_publico} rechazada.`,
    );
    const foto = rpc.findIndex((r) => r.nombre === 'moderar_foto');
    const estado = rpc.findIndex((r) => r.nombre === 'cambiar_estado');
    expect(foto).toBeGreaterThanOrEqual(0);
    expect(foto).toBeLessThan(estado);
    expect(rpc[foto]?.cuerpo).toMatchObject({
      p_foto: FOTO_PENDIENTE.id,
      p_decision: 'rechazada',
      p_motivo: 'Incidencia rechazada: No es una barrera',
    });
    expect(rpc[estado]?.cuerpo).toMatchObject({ p_estado: 'rechazada' });
  });

  test('retirada: solo administración, con motivo y código, y retira los archivos públicos', async ({
    page,
  }) => {
    const { rpc, borrados } = await simularPanel(page);
    await page.goto('gestion/');
    const nav = page.getByRole('navigation', { name: 'Listas del panel' });
    await expect(nav.getByRole('button', { name: 'Pendientes de revisión' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await nav.getByRole('button', { name: 'Publicadas' }).click();
    await expect(page.getByRole('heading', { name: 'Incidencias publicadas' })).toBeVisible();
    await expect(page.getByRole('heading', { name: INC_PUBLICADA.titulo })).toBeVisible();

    await page
      .getByRole('button', { name: `Retirar de la publicación ${INC_PUBLICADA.codigo_publico}` })
      .click();
    const grupo = page.getByRole('group', {
      name: `Retirar ${INC_PUBLICADA.codigo_publico} de la publicación`,
    });
    const motivo = grupo.getByLabel(/Motivo de la retirada/);
    await expect(motivo).toBeFocused();
    const confirmar = grupo.getByRole('button', { name: 'Confirmar la retirada' });
    await motivo.fill('Corto');
    await grupo.getByLabel(/Para confirmar, escribe el código/).fill(INC_PUBLICADA.codigo_publico);
    await expect(confirmar).toBeDisabled();
    await motivo.fill('Publicada por error en una prueba');
    await expect(confirmar).toBeEnabled();
    await axeSinInfracciones(page);

    await confirmar.click();
    await expect(page.locator('#contenido')).toContainText(
      `Incidencia ${INC_PUBLICADA.codigo_publico} retirada de la publicación.`,
    );
    expect(rpc.find((r) => r.nombre === 'retirar_publicacion')?.cuerpo).toEqual({
      p_incidencia: INC_PUBLICADA.id,
      p_motivo: 'Publicada por error en una prueba',
    });
    expect(borrados).toEqual([['prueba/publica-1.jpg']]);
  });

  test('retirada sin la migración aplicada: mensaje claro y nada se borra', async ({ page }) => {
    const { borrados } = await simularPanel(page, { retirada: 'sin-migracion' });
    await page.goto('gestion/');
    await page
      .getByRole('navigation', { name: 'Listas del panel' })
      .getByRole('button', { name: 'Publicadas' })
      .click();
    await page
      .getByRole('button', { name: `Retirar de la publicación ${INC_PUBLICADA.codigo_publico}` })
      .click();
    await page.getByLabel(/Motivo de la retirada/).fill('Publicada por error en una prueba');
    await page.getByLabel(/Para confirmar, escribe el código/).fill(INC_PUBLICADA.codigo_publico);
    await page.getByRole('button', { name: 'Confirmar la retirada' }).click();
    await expect(alerta(page)).toContainText('falta aplicar la migración 20261205100000');
    expect(borrados).toEqual([]);
  });

  test('moderación sin rol de administración: ve las publicadas, pero no puede retirarlas', async ({
    page,
  }) => {
    await simularPanel(page, { rol: 'moderador' });
    await page.goto('gestion/');
    await expect(
      page.getByRole('heading', { name: 'Incidencias pendientes de revisión' }),
    ).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Listas del panel' })
      .getByRole('button', { name: 'Publicadas' })
      .click();
    await expect(page.getByRole('heading', { name: INC_PUBLICADA.titulo })).toBeVisible();
    await expect(
      page.getByRole('button', { name: `Cambiar el estado de ${INC_PUBLICADA.codigo_publico}` }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Retirar de la publicación/ })).toHaveCount(0);
  });
});

/**
 * Seguimiento de publicadas (GSB-083, F4): estado, actuaciones, comprobaciones y contacto.
 * API y sesión SIMULADAS; incidencia y contacto FICTICIOS marcados como PRUEBA.
 */
test.describe('seguimiento de incidencias publicadas (GSB-083)', () => {
  test.skip(EN_REMOTO, 'Simula la API: solo contra la exportación de pruebas.');
  const COD = INC_PUBLICADA.codigo_publico;

  async function abrirPublicadas(page: Page) {
    await page.goto('gestion/');
    await page
      .getByRole('navigation', { name: 'Listas del panel' })
      .getByRole('button', { name: 'Publicadas' })
      .click();
    await expect(page.getByRole('heading', { name: INC_PUBLICADA.titulo })).toBeVisible();
  }

  test('cambio de estado: solo transiciones válidas, comentario y código obligatorios', async ({
    page,
  }) => {
    const { rpc } = await simularPanel(page);
    await abrirPublicadas(page);
    await page.getByRole('button', { name: `Cambiar el estado de ${COD}` }).click();
    const grupo = page.getByRole('group', {
      name: `Cambiar el estado de ${COD} (ahora: publicada)`,
    });
    await expect(grupo.getByLabel('documentada')).toBeFocused();
    await expect(grupo.getByRole('radio')).toHaveCount(3);
    await expect(grupo.getByLabel('solucionada')).toHaveCount(0);
    await expect(grupo).toContainText('registra antes una comprobación con resultado «resuelta»');
    await axeSinInfracciones(page);

    const confirmar = grupo.getByRole('button', { name: 'Confirmar el cambio de estado' });
    await grupo.getByLabel('comunicada al Ayuntamiento').check();
    await grupo.getByLabel(/Comentario del cambio/).fill('Escrito presentado en prueba');
    await expect(confirmar).toBeDisabled();
    await grupo.getByLabel(`Para confirmar, escribe el código ${COD}`).fill(COD);
    await expect(confirmar).toBeEnabled();
    await confirmar.click();

    await expect(page.locator('#contenido')).toContainText(
      `Incidencia ${COD}: estado cambiado a «comunicada al Ayuntamiento».`,
    );
    expect(rpc.find((r) => r.nombre === 'cambiar_estado')?.cuerpo).toEqual({
      p_incidencia: INC_PUBLICADA.id,
      p_estado: 'comunicada',
      p_comentario: 'Escrito presentado en prueba',
    });
    await expect(page.getByRole('button', { name: `Cambiar el estado de ${COD}` })).toBeFocused();
  });

  test('actuación del Ayuntamiento: exige referencia verificable', async ({ page }) => {
    const { rpc } = await simularPanel(page);
    await abrirPublicadas(page);
    await page.getByRole('button', { name: `Registrar una actuación de ${COD}` }).click();
    const grupo = page.getByRole('group', { name: `Registrar una actuación en ${COD}` });
    await grupo.getByLabel('Ayuntamiento (actuación acreditada)').check();
    await grupo.getByLabel(/Descripción de la actuación/).fill('Rebaje ficticio de PRUEBA');
    await grupo.getByLabel(`Para confirmar, escribe el código ${COD}`).fill(COD);
    const confirmar = grupo.getByRole('button', { name: 'Confirmar la actuación' });
    await expect(confirmar).toBeDisabled();
    await expect(grupo).toContainText('Falta completar: Una actuación del Ayuntamiento necesita');
    await axeSinInfracciones(page);

    await grupo.getByLabel(/Referencia verificable/).fill('Registro PRUEBA-1');
    await grupo.getByLabel('Mostrar esta actuación en la ficha pública').uncheck();
    await confirmar.click();
    await expect(page.locator('#contenido')).toContainText(`Actuación registrada en ${COD}.`);
    expect(rpc.find((r) => r.nombre === 'registrar_actuacion')?.cuerpo).toMatchObject({
      p_incidencia: INC_PUBLICADA.id,
      p_autor: 'ayuntamiento',
      p_descripcion: 'Rebaje ficticio de PRUEBA',
      p_acreditacion: 'Registro PRUEBA-1',
      p_publica: false,
    });
  });

  test('«solucionada» solo aparece tras registrar una comprobación «resuelta»', async ({
    page,
  }) => {
    const { rpc } = await simularPanel(page);
    await abrirPublicadas(page);
    await page.getByRole('button', { name: `Registrar una comprobación de ${COD}` }).click();
    const grupo = page.getByRole('group', { name: `Registrar una comprobación de ${COD}` });
    await expect(grupo.getByRole('radio', { name: /Fotografía «después»/ })).toBeDisabled();
    await grupo.getByLabel(/^Resuelta/).check();
    await grupo.getByLabel('Visita presencial').check();
    await grupo.getByLabel(`Para confirmar, escribe el código ${COD}`).fill(COD);
    await axeSinInfracciones(page);
    await grupo.getByRole('button', { name: 'Confirmar la comprobación' }).click();
    await expect(page.locator('#contenido')).toContainText(
      `Comprobación «resuelta» registrada en ${COD}.`,
    );
    const comprobacion = rpc.find((r) => r.nombre === 'registrar_comprobacion');
    expect(comprobacion?.cuerpo).toMatchObject({
      p_incidencia: INC_PUBLICADA.id,
      p_resultado: 'resuelta',
      p_metodo: 'visita_presencial',
      p_foto: null,
    });
    expect(comprobacion?.cuerpo.p_fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await page.getByRole('button', { name: `Cambiar el estado de ${COD}` }).click();
    const estado = page.getByRole('group', { name: /^Cambiar el estado de/ });
    await estado.getByLabel('solucionada').check();
    await expect(estado).toContainText('figurará como solucionada');
    await estado.getByLabel(/Comentario del cambio/).fill('Comprobada en prueba');
    await estado.getByLabel(`Para confirmar, escribe el código ${COD}`).fill(COD);
    await estado.getByRole('button', { name: 'Confirmar el cambio de estado' }).click();
    await expect(page.locator('#contenido')).toContainText('estado cambiado a «solucionada»');
    expect(rpc.find((r) => r.nombre === 'cambiar_estado')?.cuerpo).toMatchObject({
      p_estado: 'solucionada',
    });
  });

  test('datos de contacto: solo tras confirmar, con aviso de registro', async ({ page }) => {
    const { rpc } = await simularPanel(page);
    await abrirPublicadas(page);
    expect(rpc.some((r) => r.nombre === 'ver_contacto')).toBe(false);
    await page.getByRole('button', { name: `Ver datos de contacto de ${COD}` }).click();
    const grupo = page.getByRole('group', { name: `Ver los datos de contacto de ${COD}` });
    await expect(grupo).toContainText('queda registrada a tu nombre en la auditoría');
    await expect(grupo.getByLabel(`Para confirmar, escribe el código ${COD}`)).toBeFocused();
    await axeSinInfracciones(page);
    await grupo.getByRole('button', { name: 'Cancelar' }).click();
    expect(rpc.some((r) => r.nombre === 'ver_contacto')).toBe(false);

    await page.getByRole('button', { name: `Ver datos de contacto de ${COD}` }).click();
    await page.getByLabel(`Para confirmar, escribe el código ${COD}`).fill(COD);
    await page.getByRole('button', { name: 'Confirmar y ver los datos' }).click();
    await expect(
      page.getByRole('heading', { name: `Datos de contacto de ${COD} (consulta registrada)` }),
    ).toBeFocused();
    await expect(page.getByText(CONTACTO_PRUEBA.email)).toBeVisible();
    expect(rpc.filter((r) => r.nombre === 'ver_contacto')).toEqual([
      { nombre: 'ver_contacto', cuerpo: { p_incidencia: INC_PUBLICADA.id } },
    ]);
    await axeSinInfracciones(page);
    await page.getByRole('button', { name: 'Ocultar los datos de contacto' }).click();
    await expect(page.getByText(CONTACTO_PRUEBA.email)).toHaveCount(0);
  });

  test('datos de contacto: el límite por hora se explica en español', async ({ page }) => {
    await simularPanel(page, { contacto: 'limite' });
    await abrirPublicadas(page);
    await page.getByRole('button', { name: `Ver datos de contacto de ${COD}` }).click();
    await page.getByLabel(`Para confirmar, escribe el código ${COD}`).fill(COD);
    await page.getByRole('button', { name: 'Confirmar y ver los datos' }).click();
    await expect(alerta(page)).toContainText('límite de consultas de datos de contacto por hora');
  });
});

test.describe('equipo: asignar y revocar roles (P-31, GSB-095)', () => {
  test.skip(EN_REMOTO, 'Simula la API: solo contra la exportación de pruebas.');
  const UID = '00000000-0000-4000-8000-00000000a002'; // ficticio

  test('administración: exige comprobación y los 8 primeros caracteres; llama a asignar_rol', async ({
    page,
  }) => {
    const { rpc } = await simularPanel(page);
    await page.goto('gestion/');
    const equipo = page.getByRole('region', { name: 'Equipo (solo administración)' });
    await expect(equipo).toBeVisible();
    const asignar = equipo.getByRole('button', { name: 'Asignar el rol' });
    await expect(asignar).toBeDisabled();

    await equipo.getByLabel('Identificador de la cuenta (UID)').fill(UID);
    await equipo.getByLabel(/Administración \(además/).check();
    await expect(asignar).toBeDisabled();
    await equipo.getByLabel(/He comprobado en Supabase/).check();
    await equipo.getByLabel(/8 primeros caracteres/).fill('0000000x');
    await expect(asignar).toBeDisabled();
    await equipo.getByLabel(/8 primeros caracteres/).fill('00000000');
    await asignar.click();

    await expect(page.getByText(/Rol «administrador» asignado a la cuenta 00000000/)).toBeVisible();
    expect(rpc.filter((r) => r.nombre === 'asignar_rol').map((r) => r.cuerpo)).toEqual([
      { p_usuario: UID, p_rol: 'administrador' },
    ]);
    await expect(equipo.getByLabel('Identificador de la cuenta (UID)')).toHaveValue('');
    const r = await new AxeBuilder({ page }).include('section').withTags(ETIQUETAS_WCAG).analyze();
    expect(r.violations).toEqual([]);
  });

  test('revocar: llama a revocar_rol con el identificador', async ({ page }) => {
    const { rpc } = await simularPanel(page);
    await page.goto('gestion/');
    const equipo = page.getByRole('region', { name: 'Equipo (solo administración)' });
    await equipo.getByLabel('Identificador de la cuenta (UID)').fill(UID);
    await equipo.getByLabel(/He comprobado en Supabase/).check();
    await equipo.getByLabel(/8 primeros caracteres/).fill('00000000');
    await equipo.getByRole('button', { name: 'Revocar el acceso' }).click();
    await expect(page.getByText(/Acceso revocado a la cuenta 00000000/)).toBeVisible();
    expect(rpc.filter((x) => x.nombre === 'revocar_rol').map((x) => x.cuerpo)).toEqual([
      { p_usuario: UID },
    ]);
  });

  test('moderación: no ve la sección de equipo', async ({ page }) => {
    await simularPanel(page, { rol: 'moderador' });
    await page.goto('gestion/');
    await expect(
      page.getByRole('heading', { name: 'Incidencias pendientes de revisión' }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Equipo (solo administración)' })).toHaveCount(0);
  });
});
