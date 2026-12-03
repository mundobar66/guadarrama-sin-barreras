/**
 * Utilidades de las pruebas de base de datos.
 *
 * Cada prueba trabaja dentro de una transacción que se DESHACE al terminar:
 * los datos sintéticos (todos marcados como "PRUEBA") nunca persisten.
 */
import pg from 'pg';
import { afterAll } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { urlParaBd } from '../../scripts/db/preparar-bd.mjs';

export const pool = new pg.Pool({ connectionString: urlParaBd('gsb_pruebas'), max: 10 });
afterAll(async () => {
  await pool.end();
});

export type Cliente = pg.PoolClient;

export type Identidad =
  | { rol: 'anon'; ip?: string }
  | { rol: 'authenticated'; sub: string; aal?: 'aal1' | 'aal2'; extra?: Record<string, unknown> }
  | { rol: 'service_role' };

export const ANON: Identidad = { rol: 'anon' };
export const SERVICIO: Identidad = { rol: 'service_role' };

const ROLES = {
  anon: 'anon',
  authenticated: 'authenticated',
  service_role: 'service_role',
} as const;

export type Resultado<T = Record<string, unknown>> = {
  filas: T[];
  error: (Error & { code?: string }) | null;
};

/** Ejecuta `fn` en una transacción que siempre se deshace. */
export async function enTransaccion<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    return await fn(c);
  } finally {
    await c.query('rollback');
    c.release();
  }
}

/**
 * Ejecuta una consulta como la identidad indicada (rol de PostgreSQL + claims del JWT
 * + cabeceras HTTP simuladas). Un error no aborta la transacción: se usa un SAVEPOINT.
 */
export async function como<T = Record<string, unknown>>(
  c: Cliente,
  id: Identidad,
  sql: string,
  params: unknown[] = [],
): Promise<Resultado<T>> {
  const claims =
    id.rol === 'authenticated'
      ? { sub: id.sub, role: 'authenticated', aal: id.aal ?? 'aal2', ...(id.extra ?? {}) }
      : { role: id.rol };
  const cabeceras = {
    'x-forwarded-for': id.rol === 'anon' ? (id.ip ?? '198.51.100.1') : '198.51.100.9',
  };
  await c.query('savepoint paso');
  try {
    await c.query(`set local role ${ROLES[id.rol]}`);
    await c.query(
      `select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)`,
      [JSON.stringify(claims), JSON.stringify(cabeceras)],
    );
    const r = await c.query(sql, params);
    await c.query('reset role');
    await c.query(
      `select set_config('request.jwt.claims', '', true), set_config('request.headers', '', true)`,
    );
    await c.query('release savepoint paso');
    return { filas: r.rows as T[], error: null };
  } catch (e) {
    await c.query('rollback to savepoint paso');
    return { filas: [], error: e as Error & { code?: string } };
  }
}

/** Consulta como superusuario (preparación de datos de prueba). */
export async function admin<T = Record<string, unknown>>(
  c: Cliente,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await c.query(sql, params)).rows as T[];
}

let contadorUsuarios = 0;
export async function crearUsuario(c: Cliente): Promise<string> {
  contadorUsuarios += 1;
  const [fila] = await admin<{ id: string }>(
    c,
    `insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id`,
    [`prueba-${contadorUsuarios}-${Date.now()}@ejemplo.invalid`],
  );
  return fila!.id;
}

export async function crearMiembro(
  c: Cliente,
  rol: 'moderador' | 'administrador',
): Promise<string> {
  const id = await crearUsuario(c);
  await admin(c, `insert into gsb.miembros_equipo (usuario_id, rol) values ($1, $2)`, [id, rol]);
  return id;
}

export const moderador = (sub: string, aal: 'aal1' | 'aal2' = 'aal2'): Identidad => ({
  rol: 'authenticated',
  sub,
  aal,
});

export type IncidenciaCreada = {
  incidencia_id: string;
  codigo_publico: string;
  codigo_seguimiento: string;
};

export async function registrarIncidencia(
  c: Cliente,
  opciones: Partial<{
    lat: number;
    lng: number;
    categorias: string[];
    contacto: boolean;
    sinFoto: boolean;
  }> = {},
): Promise<IncidenciaCreada> {
  const r = await como<IncidenciaCreada>(
    c,
    SERVICIO,
    `select * from gsb.registrar_incidencia(
       p_titulo => 'PRUEBA incidencia sintética', p_descripcion => 'PRUEBA: descripción sintética, no real',
       p_lat => $1, p_lng => $2, p_categorias => $3,
       p_perfiles => '{movilidad_reducida}', p_foto_no_aportada => $4,
       p_contacto_nombre => $5, p_contacto_email => $6, p_consentimiento => $7)`,
    [
      opciones.lat ?? 40.672,
      opciones.lng ?? -4.089,
      opciones.categorias ?? ['aceras-pavimentos'],
      opciones.sinFoto ?? false,
      opciones.contacto ? 'Persona de prueba' : null,
      opciones.contacto ? 'contacto.prueba@ejemplo.invalid' : null,
      opciones.contacto ?? false,
    ],
  );
  if (r.error) throw r.error;
  return r.filas[0]!;
}

/** Añade una foto "antes" procesada y aprobada por un moderador. */
export async function fotoAprobada(
  c: Cliente,
  incidencia: string,
  mod: string,
  tipo: 'antes' | 'despues' = 'antes',
): Promise<string> {
  const ruta = `prueba/${incidencia}/${Math.random().toString(36).slice(2)}.jpg`;
  const [{ id }] = (
    await como<{ id: string }>(c, SERVICIO, `select gsb.registrar_foto($1, $2, $3) as id`, [
      incidencia,
      ruta,
      tipo,
    ])
  ).filas as [{ id: string }];
  const p = await como(c, SERVICIO, `select gsb.marcar_foto_procesada($1, $2)`, [
    id,
    `publicas/${ruta}`,
  ]);
  if (p.error) throw p.error;
  const m = await como(c, moderador(mod), `select api.moderar_foto($1, 'aprobada', $2)`, [
    id,
    'Fotografía de prueba: bordillo sin rebaje',
  ]);
  if (m.error) throw m.error;
  return id;
}

export async function publicar(c: Cliente, incidencia: string, mod: string): Promise<void> {
  await fotoAprobada(c, incidencia, mod);
  const r = await como(
    c,
    moderador(mod),
    `select api.cambiar_estado($1, 'publicada', 'Validada en prueba')`,
    [incidencia],
  );
  if (r.error) throw r.error;
}

export const PERMISO_DENEGADO = /permission denied|reservada|multifactor|insufficient/i;
