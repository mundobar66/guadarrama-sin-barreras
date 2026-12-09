/**
 * P-40 (GSB-199) · Revocación cruzada simultánea entre dos cuentas de administración.
 *
 * Cada cuenta actúa desde su PROPIA conexión y transacción, como dos llamadas RPC reales. Primero
 * se reproduce el fallo con las funciones anteriores (20261203100300) y después se comprueba que
 * la migración 20261209100000 lo corrige sin bloquear las lecturas de la moderación.
 * Todos los datos son FICTICIOS y viven en una base de datos temporal propia.
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { URL_ADMIN, prepararBd, urlParaBd } from '../../scripts/db/preparar-bd.mjs';

const BD = 'gsb_roles_concurrencia';
const A = '00000000-0000-4000-8000-0000000040a1';
const B = '00000000-0000-4000-8000-0000000040b2';
const leer = (r: string) => readFileSync(r, 'utf8');

/** Sentencia `create or replace function …$$;` completa, copiada literalmente de un archivo. */
function sentencia(sql: string, cabecera: string): string {
  const i = sql.indexOf(cabecera);
  if (i < 0) throw new Error(`No se encuentra «${cabecera}»`);
  const a = sql.indexOf('$$', i) + 2;
  return sql.slice(i, sql.indexOf('$$;', a) + 3);
}
const ANTERIOR = leer('supabase/migrations/20261203100300_api.sql');
const FUNCIONES_ANTERIORES = [
  sentencia(ANTERIOR, 'create or replace function api.asignar_rol('),
  sentencia(ANTERIOR, 'create or replace function api.revocar_rol('),
].join('\n');
const MIGRACION = leer('supabase/migrations/20261209100000_serializar_roles.sql');

async function conectar(): Promise<pg.Client> {
  const c = new pg.Client({ connectionString: urlParaBd(BD) });
  await c.connect();
  return c;
}

/** Abre una transacción como la cuenta indicada (rol `authenticated`, JWT con aal2). */
async function sesion(usuario: string): Promise<pg.Client> {
  const c = await conectar();
  await c.query('begin');
  await c.query('set local role authenticated');
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: usuario, role: 'authenticated', aal: 'aal2' }),
  ]);
  return c;
}

async function comoSuperusuario<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  const c = await conectar();
  try {
    return (await c.query(sql)).rows as T[];
  } finally {
    await c.end();
  }
}

/** Espera hasta que haya una sesión esperando un bloqueo sobre gsb.miembros_equipo. */
async function esperarBloqueada(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const [fila] = await comoSuperusuario<{ n: number }>(
      `select count(*)::int as n from pg_locks l
       where l.relation = 'gsb.miembros_equipo'::regclass and not l.granted`,
    );
    if (fila!.n > 0) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('La segunda operación no llegó a esperar el bloqueo');
}

const administracionesActivas = async () =>
  (
    await comoSuperusuario<{ usuario_id: string }>(
      `select usuario_id from gsb.miembros_equipo where activo and rol = 'administrador'
       order by usuario_id`,
    )
  ).map((f) => f.usuario_id);

/**
 * A y B actúan a la vez: A ejecuta su operación sin confirmar; B lanza la suya; A confirma.
 * Devuelve el resultado de B.
 */
async function cruzadas(
  opA: string,
  opB: string,
  { esperarBloqueo }: { esperarBloqueo: boolean },
): Promise<{ errorB: string | null }> {
  const a = await sesion(A);
  const b = await sesion(B);
  try {
    await a.query(opA, [B]);
    const promesaB = b.query(opB, [A]).then(
      () => null,
      (e: Error) => e.message,
    );
    let errorB: string | null;
    if (esperarBloqueo) {
      // Funciones nuevas: B queda esperando el bloqueo de A; A confirma y B continúa.
      await esperarBloqueada();
      await a.query('commit');
      errorB = await promesaB;
    } else {
      // Funciones anteriores: B no se bloquea; termina ANTES de que A confirme (la carrera de P-40).
      errorB = await promesaB;
      await a.query('commit');
    }
    await b.query(errorB ? 'rollback' : 'commit');
    return { errorB };
  } finally {
    await a.end().catch(() => undefined);
    await b.end().catch(() => undefined);
  }
}

beforeAll(async () => {
  await prepararBd(BD);
}, 120_000);

afterAll(async () => {
  const c = new pg.Client({ connectionString: URL_ADMIN });
  await c.connect();
  await c.query(`drop database if exists ${BD} with (force)`);
  await c.end();
});

beforeEach(async () => {
  // Dos administraciones activas y sin historial de auditoría de roles (datos ficticios).
  await comoSuperusuario(`
    delete from gsb.miembros_equipo where usuario_id in ('${A}', '${B}');
    delete from auth.users where id in ('${A}', '${B}');
    insert into auth.users (id, email) values
      ('${A}', 'admin-a.p40@ejemplo.invalid'), ('${B}', 'admin-b.p40@ejemplo.invalid');
    insert into gsb.miembros_equipo (usuario_id, rol) values
      ('${A}', 'administrador'), ('${B}', 'administrador');`);
});

describe('P-40 · situación anterior (20261203100300)', () => {
  it('dos revocaciones cruzadas simultáneas terminan las dos y no queda administración', async () => {
    await comoSuperusuario(FUNCIONES_ANTERIORES);
    try {
      const { errorB } = await cruzadas(
        'select api.revocar_rol($1)',
        'select api.revocar_rol($1)',
        { esperarBloqueo: false },
      );
      expect(errorB).toBeNull();
      expect(await administracionesActivas()).toEqual([]);
    } finally {
      await comoSuperusuario(MIGRACION);
    }
  });
});

describe('P-40 · con la migración 20261209100000', () => {
  it('revocación cruzada: la segunda espera, falla y queda una administración', async () => {
    const [{ ultimo }] = (await comoSuperusuario<{ ultimo: string }>(
      `select coalesce(max(id), 0)::text as ultimo from gsb.auditoria`,
    )) as [{ ultimo: string }];
    const { errorB } = await cruzadas('select api.revocar_rol($1)', 'select api.revocar_rol($1)', {
      esperarBloqueo: true,
    });
    expect(errorB).toMatch(/reservada a administradores/);
    expect(await administracionesActivas()).toEqual([A]);
    const auditoria = await comoSuperusuario<{ usuario_id: string; entidad_id: string }>(
      `select usuario_id, entidad_id from gsb.auditoria where accion = 'revocar_rol'
       and id > ${ultimo}`,
    );
    expect(auditoria).toEqual([{ usuario_id: A, entidad_id: B }]);
  });

  it('rebaja cruzada a moderador: la segunda falla y queda una administración', async () => {
    const { errorB } = await cruzadas(
      `select api.asignar_rol($1, 'moderador')`,
      `select api.asignar_rol($1, 'moderador')`,
      { esperarBloqueo: true },
    );
    expect(errorB).toMatch(/reservada a administradores/);
    expect(await administracionesActivas()).toEqual([A]);
  });

  it('revocación y rebaja mezcladas: queda una administración', async () => {
    const { errorB } = await cruzadas(
      'select api.revocar_rol($1)',
      `select api.asignar_rol($1, 'moderador')`,
      { esperarBloqueo: true },
    );
    expect(errorB).toMatch(/reservada a administradores/);
    expect(await administracionesActivas()).toEqual([A]);
  });

  it('el bloqueo no detiene las lecturas de la moderación', async () => {
    const a = await sesion(A);
    try {
      await a.query('select api.revocar_rol($1)', [B]);
      // Con la transacción de A abierta (y el bloqueo tomado), otra sesión lee su rol al momento.
      const lector = await sesion(A);
      try {
        const inicio = Date.now();
        const r = await lector.query(`select gsb.rol_actual() as rol`);
        expect(r.rows[0].rol).toBe('administrador');
        expect(Date.now() - inicio).toBeLessThan(1000);
      } finally {
        await lector.query('rollback');
        await lector.end();
      }
    } finally {
      await a.query('rollback');
      await a.end();
    }
    expect(await administracionesActivas()).toEqual([A, B]);
  });

  it('las operaciones normales siguen funcionando y quedan auditadas', async () => {
    const a = await sesion(A);
    try {
      await a.query(`select api.asignar_rol($1, 'moderador')`, [B]);
      await a.query(`select api.asignar_rol($1, 'administrador')`, [B]);
      await a.query('select api.revocar_rol($1)', [B]);
      await expect(a.query('select api.revocar_rol($1)', [A])).rejects.toThrow(/tu propio acceso/);
    } finally {
      await a.query('rollback');
      await a.end();
    }
  });

  it('conserva firma, seguridad y permisos: solo authenticated puede ejecutarlas', async () => {
    const filas = await comoSuperusuario<{
      firma: string;
      secdef: boolean;
      config: string[];
      anon: boolean;
      auth: boolean;
    }>(
      `select p.oid::regprocedure::text as firma, p.prosecdef as secdef, p.proconfig as config,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth
       from pg_proc p
       where p.oid in ('api.asignar_rol(uuid, text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)
       order by 1`,
    );
    expect(filas).toEqual([
      {
        firma: 'api.asignar_rol(uuid,text)',
        secdef: true,
        config: ['search_path=""'],
        anon: false,
        auth: true,
      },
      {
        firma: 'api.revocar_rol(uuid)',
        secdef: true,
        config: ['search_path=""'],
        anon: false,
        auth: true,
      },
    ]);
  });
});
