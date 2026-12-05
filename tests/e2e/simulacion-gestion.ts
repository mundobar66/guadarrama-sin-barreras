import type { Page } from '@playwright/test';
import { URL_DATOS } from './fixtures';

/**
 * Simulación mínima de Supabase Auth y de la API de moderación para la auditoría de
 * accesibilidad (GSB-083). Todo es FICTICIO: cuenta `@ejemplo.invalid`, tokens sin firma real e
 * incidencias marcadas como [PRUEBA]. Nada sale del navegador de pruebas.
 */
const CORREO = 'prueba-auditoria@ejemplo.invalid';
const FACTOR = '00000000-0000-4000-8000-0000000000f2';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(aal: 'aal1' | 'aal2') {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: '00000000-0000-4000-8000-000000000002',
    email: CORREO,
    aal,
    amr: [{ method: 'password', timestamp: exp - 3600 }],
    exp,
    session_id: '00000000-0000-4000-8000-0000000000ab',
    role: 'authenticated',
  })}.firma-de-prueba`;
}

const INC_PENDIENTE = {
  id: '00000000-0000-4000-8000-0000000000e1',
  codigo_publico: 'GSB-2099-000951',
  estado: 'pendiente_revision',
  titulo: '[PRUEBA] Barrera ficticia de la auditoría',
  descripcion: 'Incidencia ficticia de la auditoría automatizada de accesibilidad.',
  lat: 40.67,
  lng: -4.01,
  referencia_lugar: 'Lugar ficticio',
  categorias: ['acera'],
  perfiles_afectados: [],
  foto_no_aportada: false,
  motivo_sin_foto: null,
  creada_en: '2099-01-01T10:00:00Z',
  fotos_pendientes: 1,
};
const FOTO_PENDIENTE = {
  id: '00000000-0000-4000-8000-0000000000e2',
  estado_moderacion: 'pendiente',
  ruta_cuarentena: 'prueba/foto-auditoria.jpg',
  texto_alternativo: null,
  motivo_rechazo: null,
};
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

export type EstadoGestion = 'acceso' | 'mfa-codigo' | 'sin-rol' | 'bandeja';

/** Prepara la página para que `gestion/` se abra en el estado de acceso indicado. */
export async function simularGestion(page: Page, estado: EstadoGestion) {
  const aal = estado === 'mfa-codigo' ? 'aal1' : 'aal2';
  const usuario = {
    id: '00000000-0000-4000-8000-000000000002',
    aud: 'authenticated',
    role: 'authenticated',
    email: CORREO,
    app_metadata: {},
    user_metadata: {},
    factors: [{ id: FACTOR, factor_type: 'totp', status: 'verified', friendly_name: 'prueba' }],
    created_at: '2026-12-01T00:00:00Z',
  };
  if (estado !== 'acceso') {
    const sesion = JSON.stringify({
      access_token: jwt(aal),
      refresh_token: `refresco-${aal}`,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: usuario,
    });
    await page.addInitScript((s) => sessionStorage.setItem('gsb-gestion', s), sesion);
  }
  await page.route(`${URL_DATOS}/auth/v1/**`, (route) => {
    const ruta = new URL(route.request().url()).pathname.replace('/auth/v1', '');
    if (ruta === '/user') return route.fulfill({ json: usuario });
    if (ruta === `/factors/${FACTOR}/challenge`) {
      return route.fulfill({
        json: { id: 'reto-prueba', type: 'totp', expires_at: Date.now() / 1000 + 300 },
      });
    }
    if (ruta === '/logout') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ status: 404, json: { msg: 'no simulado' } });
  });
  await page.route(`${URL_DATOS}/storage/v1/**`, (route) =>
    route.fulfill({ body: PNG_1X1, contentType: 'image/png' }),
  );
  await page.route(`${URL_DATOS}/rest/v1/rpc/**`, (route) => {
    const req = route.request();
    const nombre = new URL(req.url()).pathname.split('/').pop() ?? '';
    let cuerpo: Record<string, unknown> = {};
    try {
      cuerpo = req.postDataJSON() ?? {};
    } catch {
      /* sin cuerpo */
    }
    switch (nombre) {
      case 'mi_perfil':
        return route.fulfill({ json: estado === 'sin-rol' ? [] : [{ rol: 'administrador' }] });
      case 'bandeja_moderacion':
        return route.fulfill({
          json: cuerpo.p_estado === 'pendiente_revision' ? [INC_PENDIENTE] : [],
        });
      case 'fotos_moderacion':
        return route.fulfill({ json: [FOTO_PENDIENTE] });
      default:
        return route.fulfill({ status: 204, body: '' });
    }
  });
}
