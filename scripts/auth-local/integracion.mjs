// Verificación de integración LOCAL contra Supabase Auth real (supabase/gotrue v2.186.0).
// Cuentas ficticias @ejemplo.invalid, contraseñas de prueba, correos capturados por un sumidero
// SMTP local. Nada sale de esta máquina. Se lanza con scripts/auth-local/ejecutar.sh.
import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.env.GSB_AUTH_TRABAJO; // carpeta temporal con jwt.txt y correos/
const AUTH = 'http://127.0.0.1:9999';
const WEB = 'http://127.0.0.1:4173/guadarrama-sin-barreras/';
const SECRETO = fs.readFileSync(path.join(DIR, 'jwt.txt'), 'utf8').trim();
const CLAVE1 = 'frase de prueba integracion uno';
const CLAVE2 = 'frase de prueba integracion dos';
const resultados = [];
const ok = (n, cond, det = '') => {
  resultados.push({ n, ok: !!cond, det });
  console.log(`${cond ? 'OK   ' : 'FALLO'} ${n}${det ? ' · ' + det : ''}`);
};

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwtAdmin() {
  const cab = b64({ alg: 'HS256', typ: 'JWT' });
  const cuerpo = b64({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600 });
  const firma = crypto.createHmac('sha256', SECRETO).update(`${cab}.${cuerpo}`).digest('base64url');
  return `${cab}.${cuerpo}.${firma}`;
}
async function admin(metodo, ruta, cuerpo) {
  const r = await fetch(`${AUTH}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${jwtAdmin()}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}
function sql(q) {
  return execSync(
    `docker exec gsb-auth-db psql -h localhost -U supabase_admin -d postgres -tAc "${q.replace(/"/g, '\\"')}"`,
  )
    .toString()
    .trim();
}
function totp(secreto) {
  const alf = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secreto.replace(/=+$/, '').toUpperCase())
    bits += alf.indexOf(c).toString(2).padStart(5, '0');
  const clave = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8);
  ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
  const h = crypto.createHmac('sha1', clave).update(ctr).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
function correosPara(dest) {
  const d = path.join(DIR, 'correos');
  return fs
    .readdirSync(d)
    .sort()
    .map((f) => fs.readFileSync(path.join(d, f), 'utf8'))
    .filter((t) => t.includes(dest));
}
function enlaceDe(eml) {
  const qp = eml
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const m = qp.match(/href="([^"]+)"/);
  return m ? m[1].replace(/&amp;/g, '&') : null;
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function nuevaPagina(navegador) {
  const ctx = await navegador.newContext();
  const page = await ctx.newPage();
  // Auth → GoTrue local. Resto de la API ficticia: mi_perfil sin rol (no hay base de datos de la app).
  await page.route('https://datos-prueba.invalid/auth/v1/**', async (route) => {
    const u = new URL(route.request().url());
    const resp = await route.fetch({
      url: `${AUTH}${u.pathname.replace('/auth/v1', '')}${u.search}`,
    });
    await route.fulfill({ response: resp });
  });
  await page.route('https://datos-prueba.invalid/rest/v1/rpc/mi_perfil', (route) =>
    route.fulfill({ json: [{ rol: null }] }),
  );
  await page.route('https://datos-prueba.invalid/rest/v1/rpc/**', (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 204, body: '' }),
  );
  return page;
}

async function elegirClave(page, clave) {
  await page.getByRole('heading', { name: 'Elige tu contraseña' }).waitFor();
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(clave);
  await page.getByLabel('Repite la contraseña nueva').fill(clave);
  await page.getByRole('button', { name: 'Guardar la contraseña' }).click();
  await page.waitForURL(/\/gestion\/$/);
}
async function entrar(page, correo, clave) {
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.getByLabel('Contraseña', { exact: true }).fill(clave);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

(async () => {
  const navegador = await chromium.launch();
  try {
    // ── Escenario A: caso de la persona titular. Invitada, nunca confirmó, enlace perdido.
    const A = 'titular-prueba@ejemplo.invalid';
    const inv = await admin('POST', '/invite', { email: A });
    ok(
      'A1 invitación creada por la administración (API admin local)',
      inv.status === 200,
      `HTTP ${inv.status}`,
    );
    await espera(500);
    const enlaceInv = enlaceDe(correosPara(A)[0] ?? '');
    ok(
      'A2 la plantilla de invitación genera el enlace a /gestion/activar/ con token_hash y type=invite',
      /^http:\/\/127\.0\.0\.1:4173\/guadarrama-sin-barreras\/gestion\/activar\/\?token_hash=[0-9a-f]{20,}&type=invite$/.test(
        enlaceInv ?? '',
      ),
      (enlaceInv ?? 'sin enlace').replace(/token_hash=[0-9a-f]+/, 'token_hash=…'),
    );
    ok(
      'A3 cuenta invitada sin confirmar (como en producción)',
      sql(`select email_confirmed_at is null from auth.users where email='${A}'`) === 't',
    );

    // La invitación NO se usa: se pide un enlace de recuperación desde el panel.
    let page = await nuevaPagina(navegador);
    await page.goto(`${WEB}gestion/`);
    await page
      .getByRole('button', { name: '¿Has olvidado la contraseña o no la has creado todavía?' })
      .click();
    await page.getByLabel('Correo electrónico').fill(A);
    await page.getByRole('button', { name: 'Enviar el enlace' }).click();
    await page.getByText(/^Si ese correo pertenece/).waitFor();
    await espera(800);
    const enlaceRec = enlaceDe(correosPara(A)[1] ?? '');
    ok(
      'A4 «¿Has olvidado…?» envía el correo de recuperación con enlace a /gestion/activar/ y type=recovery',
      /\/gestion\/activar\/\?token_hash=[0-9a-f]{20,}&type=recovery$/.test(enlaceRec ?? ''),
    );
    // Un «analizador de correo» abre el enlace sin pulsar Continuar: no debe consumirlo.
    const escaner = await nuevaPagina(navegador);
    await escaner.goto(enlaceRec);
    await escaner.getByRole('button', { name: 'Continuar' }).waitFor();
    await escaner.close();
    await page.goto(enlaceRec);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await elegirClave(page, CLAVE1);
    ok(
      'A5 abrir el enlace sin pulsar «Continuar» no lo consume; después se fija la contraseña',
      true,
    );
    ok(
      'A6 la recuperación CONFIRMA la cuenta invitada pendiente',
      sql(`select email_confirmed_at is not null from auth.users where email='${A}'`) === 't',
    );
    ok(
      'A7 la sesión del enlace queda cerrada (sin sesiones activas)',
      sql(
        `select count(*) from auth.sessions s join auth.users u on u.id=s.user_id where u.email='${A}'`,
      ) === '0',
    );

    await entrar(page, A, CLAVE1);
    await page.getByRole('heading', { name: 'Verificación en dos pasos' }).waitFor();
    const secreto = (await page.locator('code').innerText()).trim();
    ok(
      'A8 primer acceso con la contraseña nueva → alta obligatoria de TOTP (QR + clave)',
      secreto.length >= 16,
    );
    await page.getByLabel('Código de 6 cifras').fill(totp(secreto));
    await page.getByRole('button', { name: 'Verificar' }).click();
    await page.getByRole('heading', { name: 'Sin permisos' }).waitFor();
    ok(
      'A9 TOTP verificado: sesión aal2 (el panel pasa a comprobar el rol en la base de datos)',
      true,
    );
    ok(
      'A10 factor TOTP verificado en el servidor',
      sql(
        `select count(*) from auth.mfa_factors f join auth.users u on u.id=f.user_id where u.email='${A}' and f.status='verified'`,
      ) === '1',
    );
    await page.context().close();

    // ── Escenario B: la invitación usada directamente (enlace nuevo de invitación).
    const B = 'invitada-prueba@ejemplo.invalid';
    await admin('POST', '/invite', { email: B });
    await espera(500);
    page = await nuevaPagina(navegador);
    await page.goto(enlaceDe(correosPara(B)[0]));
    await page.getByRole('heading', { name: 'Activar tu cuenta' }).waitFor();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByLabel('Contraseña nueva', { exact: true }).waitFor();
    await page.getByLabel('Contraseña nueva', { exact: true }).fill('once letras');
    await page.getByLabel('Repite la contraseña nueva').fill('once letras');
    await page.getByRole('button', { name: 'Guardar la contraseña' }).click();
    await page.getByText(/al menos 12 caracteres/).waitFor();
    await elegirClave(page, CLAVE1);
    ok(
      'B1 invitación aceptada: contraseña fijada y cuenta confirmada',
      sql(
        `select email_confirmed_at is not null and encrypted_password <> '' from auth.users where email='${B}'`,
      ) === 't',
    );
    // Reutilizar el mismo enlace: debe fallar.
    await page.goto(enlaceDe(correosPara(B)[0]));
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('heading', { name: 'No se puede usar este enlace' }).waitFor();
    ok('B2 el enlace ya usado se rechaza con mensaje claro', true);
    await page.context().close();

    // ── Escenario C: recuperación de una cuenta que YA tiene TOTP (la de A).
    page = await nuevaPagina(navegador);
    await page.goto(`${WEB}gestion/`);
    await page
      .getByRole('button', { name: '¿Has olvidado la contraseña o no la has creado todavía?' })
      .click();
    await page.getByLabel('Correo electrónico').fill(A);
    await page.getByRole('button', { name: 'Enviar el enlace' }).click();
    await page.getByText(/^Si ese correo pertenece/).waitFor();
    await espera(800);
    await page.goto(enlaceDe(correosPara(A).at(-1)));
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('heading', { name: 'Verificación en dos pasos' }).waitFor();
    ok('C1 recuperación con TOTP activo: se pide el código ANTES de cambiar la contraseña', true);
    await page.getByLabel('Código de 6 cifras').fill(totp(secreto));
    await page.getByRole('button', { name: 'Verificar' }).click();
    await elegirClave(page, CLAVE2);
    ok('C2 con el código correcto se cambia la contraseña', true);
    await entrar(page, A, CLAVE1);
    await page.getByText('Correo o contraseña incorrectos.').waitFor();
    await entrar(page, A, CLAVE2);
    await page.getByRole('heading', { name: 'Verificación en dos pasos' }).waitFor();
    ok(
      'C3 la contraseña antigua deja de valer; la nueva pide el código TOTP (no da acceso sola)',
      true,
    );
    await page.context().close();

    // ── Escenario D: comportamiento del servidor (sin navegador).
    // API directa de GoTrue (sin navegador).
    const gen = await admin('POST', '/admin/generate_link', { type: 'recovery', email: A });
    const v = await fetch(`${AUTH}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'recovery', token_hash: gen.json.hashed_token }),
    });
    const s = await v.json();
    const up = await fetch(`${AUTH}/user`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.access_token}` },
      body: JSON.stringify({ password: 'frase de prueba integracion tres' }),
    });
    const upj = await up.json().catch(() => ({}));
    ok(
      'D1 [servidor] con TOTP activo, rechaza cambiar la contraseña con sesión aal1 de recuperación',
      up.status === 401 && (upj.error_code ?? upj.code) === 'insufficient_aal',
      `HTTP ${up.status} ${upj.error_code ?? upj.code ?? ''}`.trim(),
    );
    const gen2 = await admin('POST', '/admin/generate_link', { type: 'recovery', email: B });
    const v2 = await (
      await fetch(`${AUTH}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'recovery', token_hash: gen2.json.hashed_token }),
      })
    ).json();
    const corta = await fetch(`${AUTH}/user`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${v2.access_token}` },
      body: JSON.stringify({ password: 'once letras' }),
    });
    const cj = await corta.json().catch(() => ({}));
    ok(
      'D2 [servidor] con mínimo 12 configurado, rechaza 11 caracteres (weak_password)',
      corta.status === 422 && (cj.error_code ?? cj.code) === 'weak_password',
      `HTTP ${corta.status} ${cj.error_code ?? cj.code}`,
    );
    const sinCuenta = await fetch(`${AUTH}/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'no-existe@ejemplo.invalid' }),
    });
    ok(
      'D3 [servidor] /recover responde igual para una cuenta inexistente (no revela altas)',
      sinCuenta.status === 200,
      `HTTP ${sinCuenta.status}`,
    );

    // D4 (GSB-089) · Control positivo de «Require current password»: una sesión NORMAL (inicio con
    // contraseña, sin enlace de recuperación) intenta cambiar la contraseña sin dar la actual.
    // Si el ajuste está activo debe rechazarse; si no, se acepta. Demuestra que el ajuste ensayado
    // estaba realmente en vigor cuando A–C (activación y recuperación) siguen pasando.
    const exigeActual = (process.env.GSB_AUTH_EXTRA ?? '').includes(
      'UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD=true',
    );
    const D4 = 'control-actual@ejemplo.invalid';
    await admin('POST', '/admin/users', { email: D4, password: CLAVE1, email_confirm: true });
    const ses = await fetch(`${AUTH}/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: D4, password: CLAVE1 }),
    }).then((x) => x.json());
    const cambio = await fetch(`${AUTH}/user`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${ses.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: CLAVE2 }),
    });
    const cuerpoCambio = await cambio.json().catch(() => ({}));
    ok(
      `D4 [servidor] sesión normal sin contraseña actual: ${exigeActual ? 'RECHAZADO (ajuste activo)' : 'aceptado (ajuste inactivo)'}`,
      exigeActual ? cambio.status >= 400 : cambio.status === 200,
      `HTTP ${cambio.status} ${cuerpoCambio.error_code ?? cuerpoCambio.code ?? ''}`,
    );
    if (exigeActual) {
      const conActual = await fetch(`${AUTH}/user`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${ses.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: CLAVE2, current_password: CLAVE1 }),
      });
      ok(
        'D5 [servidor] con current_password correcta sí se cambia',
        conActual.status === 200,
        `HTTP ${conActual.status}`,
      );
    }

    // ── Escenario E: enlace con la plantilla POR DEFECTO (redirige a la portada con #access_token).
    const E = 'antigua-prueba@ejemplo.invalid';
    const genE = await admin('POST', '/admin/generate_link', { type: 'invite', email: E });
    const r = await fetch(genE.json.action_link, { redirect: 'manual' });
    const destino = r.headers.get('location') ?? '';
    ok(
      'E1 [servidor] enlace por defecto → portada (Site URL) con #access_token y type=invite',
      destino.startsWith(WEB + '#access_token=') && destino.includes('type=invite'),
      destino
        .replace(/access_token=[^&]+/, 'access_token=…')
        .replace(/refresh_token=[^&]+/, 'refresh_token=…')
        .slice(0, 140),
    );
    page = await nuevaPagina(navegador);
    await page.goto(destino);
    await page.getByRole('heading', { name: 'Activar tu cuenta' }).waitFor();
    ok(
      'E2 la portada reenvía a /gestion/activar/ y borra el token de la barra de direcciones',
      /\/gestion\/activar\/$/.test(page.url()),
    );
    await page.getByRole('button', { name: 'Continuar' }).click();
    await elegirClave(page, CLAVE1);
    ok(
      'E3 con el enlace antiguo también se fija la contraseña',
      sql(
        `select email_confirmed_at is not null and encrypted_password <> '' from auth.users where email='${E}'`,
      ) === 't',
    );
    await page.context().close();
  } catch (e) {
    ok('EXCEPCIÓN', false, String(e).slice(0, 400));
  } finally {
    await navegador.close();
    const fallos = resultados.filter((x) => !x.ok).length;
    console.log(`\nRESUMEN: ${resultados.length - fallos}/${resultados.length} OK`);
    process.exit(fallos ? 1 : 0);
  }
})();
