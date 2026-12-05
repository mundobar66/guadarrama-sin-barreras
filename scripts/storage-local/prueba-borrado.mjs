#!/usr/bin/env node
/**
 * GSB-078 · P-36: borrado REAL en Supabase Storage (storage-api) con las políticas de la migración
 * 20261205100000. Lo lanza scripts/storage-local/ejecutar.sh (contenedores locales). Datos FICTICIOS.
 *
 *   --claves   imprime las claves anon y service_role (JWT locales) para arrancar storage-api.
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StorageClient } from '@supabase/storage-js';
import pg from 'pg';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SECRETO = process.env.GSB_SECRETO_JWT ?? '';
const URL_BD = process.env.GSB_URL_BD ?? '';
const URL_ST = process.env.GSB_URL_STORAGE ?? '';
const ADMIN = '00000000-0000-4000-8000-00000000a001';
const MOD = '00000000-0000-4000-8000-00000000a002';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function jwt(claims) {
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  })}`;
  return `${cuerpo}.${createHmac('sha256', SECRETO).update(cuerpo).digest('base64url')}`;
}
const ANON = jwt({ role: 'anon' });
const SERVICIO = jwt({ role: 'service_role' });
const persona = (sub, aal) => jwt({ role: 'authenticated', sub, aal, session_id: sub });

if (process.argv.includes('--claves')) {
  console.log(`${ANON}\n${SERVICIO}`);
  process.exit(0);
}

const resultados = [];
function comprobar(nombre, ok, detalle = '') {
  resultados.push({ nombre, ok });
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${nombre}${detalle ? ` (${detalle})` : ''}`);
}

const bd = new pg.Client({ connectionString: URL_BD });
await bd.connect();
const q = async (sql, p = []) => (await bd.query(sql, p)).rows;
async function como(sub, aal, sql, p = []) {
  await bd.query('begin');
  await bd.query('set local role authenticated');
  await bd.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub, role: 'authenticated', aal }),
  ]);
  try {
    const r = await bd.query(sql, p);
    await bd.query('commit');
    return r.rows;
  } catch (e) {
    await bd.query('rollback');
    throw e;
  }
}
async function servicio(sql, p = []) {
  await bd.query('begin');
  await bd.query('set local role service_role');
  const r = await bd.query(sql, p);
  await bd.query('commit');
  return r.rows;
}

// 1. Migraciones anteriores a 20261205100000 (como «postgres», igual que el SQL Editor).
const dir = join(raiz, 'supabase', 'migrations');
const migraciones = (await import('node:fs'))
  .readdirSync(dir)
  .filter((f) => f.endsWith('.sql') && !f.startsWith('20261205100000'))
  .sort();
for (const m of migraciones) {
  await bd.query('begin');
  await bd.query(readFileSync(join(dir, m), 'utf8'));
  await bd.query('commit');
}
console.log(`Migraciones previas aplicadas: ${migraciones.length}`);

// 2. Datos ficticios con la huella de producción.
await q(`insert into auth.users (id, email, aud, role) values
         ('${ADMIN}', 'admin.prueba@ejemplo.invalid', 'authenticated', 'authenticated'),
         ('${MOD}', 'moderacion.prueba@ejemplo.invalid', 'authenticated', 'authenticated')`);
await q(`insert into gsb.miembros_equipo (usuario_id, rol) values
         ('${ADMIN}', 'administrador'), ('${MOD}', 'moderador')`);
await q(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
         values ('00000000-0000-4000-8000-0000000000f1', '${ADMIN}', 'prueba', 'totp', 'verified', now(), now())`);
const registrar = async (titulo) =>
  (
    await servicio(
      `select incidencia_id from gsb.registrar_incidencia(p_titulo => $1,
         p_descripcion => 'PRUEBA local de Storage (P-36)', p_lat => 40.672, p_lng => -4.089,
         p_categorias => '{aceras-pavimentos}', p_perfiles => '{movilidad_reducida}',
         p_foto_no_aportada => false, p_contacto_nombre => null, p_contacto_email => null,
         p_consentimiento => false)`,
      [titulo],
    )
  )[0].incidencia_id;
const foto = async (inc, ruta) =>
  (await servicio(`select gsb.registrar_foto($1, $2, 'antes') as id`, [inc, ruta]))[0].id;
const aprobada = async (inc, ruta) => {
  const id = await foto(inc, ruta);
  await servicio(`select gsb.marcar_foto_procesada($1, $2)`, [id, ruta]);
  await como(MOD, 'aal2', `select api.moderar_foto($1, 'aprobada', 'Foto de prueba local')`, [id]);
};
const uno = await registrar('PRUEBA 1');
const dos = await registrar('PRUEBA 2');
const tres = await registrar('PRUEBA 3 (se rechazará)');
const cuatro = await registrar('PRUEBA 4 (se publicará y retirará)');
await foto(uno, 'p36/uno.jpg');
await foto(dos, 'p36/dos.jpg');
await aprobada(tres, 'p36/tres.jpg');
await aprobada(cuatro, 'p36/cuatro.jpg');
await como(MOD, 'aal2', `select api.cambiar_estado($1, 'rechazada', 'PRUEBA')`, [uno]);
await como(MOD, 'aal2', `select api.cambiar_estado($1, 'rechazada', 'PRUEBA')`, [dos]);
await como(MOD, 'aal2', `select api.cambiar_estado($1, 'publicada', 'PRUEBA')`, [cuatro]);
await q(`alter table gsb.incidencias disable trigger user`);
await q(`update gsb.incidencias set creada_en = '2026-12-03 13:41:11.86226+00' where id = $1`, [
  uno,
]);
await q(`alter table gsb.incidencias enable trigger user`);

// 3. Archivos públicos subidos como lo hace aprobar-foto (service_role).
const st = (token) => new StorageClient(URL_ST, { apikey: ANON, Authorization: `Bearer ${token}` });
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);
for (const r of ['p36/tres.jpg', 'p36/cuatro.jpg']) {
  const { error } = await st(SERVICIO)
    .from('fotos-publicas')
    .upload(r, JPEG, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
}
const publico = async (r) =>
  (await fetch(`${URL_ST}/object/public/fotos-publicas/${r}`)).status === 200;
comprobar(
  'Archivos subidos y accesibles por URL pública',
  (await publico('p36/tres.jpg')) && (await publico('p36/cuatro.jpg')),
);

// 4. SQL 07 SIN MODIFICAR (aquí la base sí se llama «postgres»).
const r07 = await bd.query(
  readFileSync(join(raiz, 'supabase/manual/07-p34-y-retirada.sql'), 'utf8'),
);
const filas07 = r07.at(-1).rows;
comprobar(
  `SQL 07 sin modificar: ${filas07.length} filas, todas OK`,
  filas07.length === 20 && filas07.every((f) => f.resultado === 'OK'),
  filas07
    .filter((f) => f.resultado !== 'OK')
    .map((f) => f.comprobacion)
    .join('; '),
);

// 5. Borrados reales por HTTP.
const borrar = async (token, r) => {
  const { data, error } = await st(token).from('fotos-publicas').remove([r]);
  return { borradas: (data ?? []).map((o) => o.name), error: error?.message };
};
let b = await borrar(ANON, 'p36/cuatro.jpg');
comprobar(
  'Anónimo NO puede borrar una foto publicada',
  b.borradas.length === 0 && (await publico('p36/cuatro.jpg')),
);
b = await borrar(persona(MOD, 'aal2'), 'p36/cuatro.jpg');
comprobar(
  'Moderación (aal2) NO puede borrar una foto publicada',
  b.borradas.length === 0 && (await publico('p36/cuatro.jpg')),
);
b = await borrar(persona(MOD, 'aal2'), 'p36/tres.jpg');
comprobar(
  'Moderación NO puede borrar la foto aprobada de una incidencia pendiente',
  b.borradas.length === 0 && (await publico('p36/tres.jpg')),
);

await como(MOD, 'aal2', `select api.cambiar_estado($1, 'rechazada', 'PRUEBA P-36')`, [tres]);
const [{ estado_moderacion: e3 }] = await q(
  `select estado_moderacion from gsb.fotos where ruta_publica = 'p36/tres.jpg'`,
);
comprobar(
  'Al rechazar la incidencia, su foto aprobada queda rechazada (disparador P-34)',
  e3 === 'rechazada',
);
b = await borrar(persona(MOD, 'aal1'), 'p36/tres.jpg');
comprobar(
  'Moderación SIN segundo factor (aal1) NO puede borrar',
  b.borradas.length === 0 && (await publico('p36/tres.jpg')),
);
b = await borrar(persona(MOD, 'aal2'), 'p36/tres.jpg');
comprobar(
  'Moderación (aal2) SÍ borra el archivo de la foto rechazada y deja de ser público',
  b.borradas.includes('p36/tres.jpg') && !(await publico('p36/tres.jpg')),
);

const rutas = await como(ADMIN, 'aal2', `select * from api.retirar_publicacion($1, $2)`, [
  cuatro,
  'Publicada por error en la prueba local P-36',
]);
comprobar(
  'api.retirar_publicacion devuelve la ruta pública',
  rutas.length === 1 && rutas[0].ruta_publica === 'p36/cuatro.jpg',
);
b = await borrar(persona(ADMIN, 'aal2'), 'p36/cuatro.jpg');
comprobar(
  'Administración (aal2) borra el archivo de la publicación retirada',
  b.borradas.includes('p36/cuatro.jpg') && !(await publico('p36/cuatro.jpg')),
);
const [{ n }] = await q(
  `select count(*)::int as n from storage.objects where bucket_id = 'fotos-publicas'`,
);
comprobar('No queda ningún objeto en fotos-publicas', n === 0);

const r08 = await bd.query(
  readFileSync(join(raiz, 'supabase/manual/08-estado-migracion-07.sql'), 'utf8'),
);
const estado = Object.fromEntries(r08.rows.map((f) => [f.orden, f.resultado]));
comprobar(
  `SQL 08 sin modificar: ${estado[99]}; objetos públicos ${estado[13]}`,
  estado[99] === 'APLICADA' && estado[13] === '0 / 0',
);

// 6. Reversión (09) y reaplicación (07) con los roles reales de Supabase.
const leerManual = (a) => readFileSync(join(raiz, 'supabase/manual', a), 'utf8');
const ultima = (r) => (Array.isArray(r) ? r.at(-1) : r).rows;
const f09 = ultima(await bd.query(leerManual('09-reversion-07.sql')));
comprobar(
  'SQL 09 sin modificar: reversión completa',
  f09.every((f) => f.resultado === 'OK') && f09.at(-1).comprobacion === 'REVERSIÓN COMPLETADA',
);
let e = Object.fromEntries(
  (await bd.query(leerManual('08-estado-migracion-07.sql'))).rows.map((f) => [
    f.orden,
    f.resultado,
  ]),
);
comprobar(`SQL 08 tras la reversión: ${e[99]}`, e[99] === 'NO APLICADA (revertida)');
const f07 = ultima(await bd.query(leerManual('07-p34-y-retirada.sql')));
comprobar(
  'SQL 07 se puede volver a aplicar',
  f07.every((f) => f.resultado === 'OK'),
);
e = Object.fromEntries(
  (await bd.query(leerManual('08-estado-migracion-07.sql'))).rows.map((f) => [
    f.orden,
    f.resultado,
  ]),
);
comprobar(`SQL 08 final: ${e[99]}`, e[99] === 'APLICADA');

await bd.end();
const fallos = resultados.filter((r) => !r.ok).length;
console.log(
  `\nResultado: ${resultados.length - fallos}/${resultados.length} comprobaciones correctas`,
);
process.exit(fallos ? 1 : 0);
