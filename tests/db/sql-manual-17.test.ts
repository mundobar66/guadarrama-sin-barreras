/**
 * GSB-199 · P-40 · Pruebas de los SQL manuales 17 (aplicar), 18 (estado, solo lectura) y
 * 19 (revertir) de la migración 20261209100000.
 *
 * Plantilla: todas las migraciones ANTERIORES a 20261209100000 (estado de producción a efectos de
 * estas dos funciones), con un administrador ficticio con MFA. Como en 10 y 13,
 * current_database() = 'postgres' se sustituye por «true».
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { URL_ADMIN, listarMigraciones, urlParaBd } from '../../scripts/db/preparar-bd.mjs';
// @ts-expect-error -- módulo JavaScript sin tipos
import { SALIDAS, VERSION, generar } from '../../scripts/sql-manual/generar-17.mjs';

const PLANTILLA = 'gsb_m17_plantilla';
const ADMIN = '00000000-0000-4000-8000-00000000a171';
const leer = (r: string) => readFileSync(r, 'utf8');
const local = (s: string) => s.replaceAll("current_database() = 'postgres'", 'true');
const SQL = {
  aplicar: local(leer(SALIDAS.aplicar)),
  estado: local(leer(SALIDAS.estado)),
  revertir: local(leer(SALIDAS.revertir)),
};
const crlf = (s: string) => s.replace(/\r?\n/g, '\r\n');

type Fila = Record<string, unknown>;
const creadas: string[] = [];
let contador = 0;

async function conectar<T>(url: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end().catch(() => undefined);
  }
}
const conAdmin = <T>(fn: (c: pg.Client) => Promise<T>) => conectar(URL_ADMIN, fn);
const conBd = <T>(bd: string, fn: (c: pg.Client) => Promise<T>) => conectar(urlParaBd(bd), fn);

async function ejecutar(bd: string, sql: string): Promise<Fila[]> {
  return conBd(bd, async (c) => {
    const r = (await c.query(sql)) as unknown as pg.QueryResult | pg.QueryResult[];
    const ultima = Array.isArray(r) ? r[r.length - 1]! : r;
    return ultima.rows as Fila[];
  });
}
const consultar = (bd: string, sql: string) =>
  conBd(bd, async (c) => (await c.query(sql)).rows as Fila[]);

async function estado(bd: string): Promise<Record<number, string>> {
  const filas = await ejecutar(bd, SQL.estado);
  return Object.fromEntries(filas.map((f) => [Number(f.orden), String(f.resultado)]));
}

async function copia(): Promise<string> {
  contador += 1;
  const bd = `gsb_m17_${process.pid}_${contador}`;
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${bd} with (force)`);
    await c.query(`create database ${bd} template ${PLANTILLA}`);
  });
  creadas.push(bd);
  return bd;
}

/** Resumen de lo que no debe cambiar cuando un SQL aborta. */
const instantanea = (bd: string) =>
  consultar(
    bd,
    `select (select md5(string_agg(a::text, '|' order by a.id)) from gsb.auditoria a) as aud,
            (select md5(string_agg(m::text, '|' order by m.usuario_id)) from gsb.miembros_equipo m) as equipo,
            (select md5(string_agg(md5(prosrc), '|' order by oid)) from pg_proc
              where oid in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)) as funciones`,
  );

async function abortaSinCambios(bd: string, sql: string, mensaje: RegExp) {
  const antes = await instantanea(bd);
  await expect(ejecutar(bd, sql)).rejects.toThrow(mensaje);
  expect(await instantanea(bd)).toEqual(antes);
}

beforeAll(async () => {
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${PLANTILLA} with (force)`);
    await c.query(`create database ${PLANTILLA}`);
  });
  await conBd(PLANTILLA, async (c) => {
    const archivos = [
      'supabase/pruebas/entorno-supabase.sql',
      ...(await listarMigraciones()).filter((f: string) => f.split('/').pop()! < `${VERSION}_`),
    ];
    for (const a of archivos) await c.query(leer(a));
    await c.query(`
      insert into auth.users (id, email) values ('${ADMIN}', 'admin.prueba17@ejemplo.invalid');
      insert into gsb.miembros_equipo (usuario_id, rol) values ('${ADMIN}', 'administrador');
      insert into auth.mfa_factors values
        ('00000000-0000-4000-8000-0000000017f1', '${ADMIN}', 'verified', 'totp');`);
  });
}, 120_000);

afterAll(async () => {
  await conAdmin(async (c) => {
    for (const bd of [...creadas, PLANTILLA]) {
      await c.query(`drop database if exists ${bd} with (force)`);
    }
  });
});

describe('SQL manual 17/18/19 (P-40)', () => {
  it('los archivos están al día con la migración y el generador', () => {
    for (const [ruta, contenido] of Object.entries(generar() as Record<string, string>)) {
      expect(leer(ruta), ruta).toBe(contenido);
    }
    expect(leer(SALIDAS.aplicar)).toContain(
      leer(`supabase/migrations/${VERSION}_serializar_roles.sql`).trim(),
    );
  });

  it('18 no depende de incidencias concretas (GSB-196) ni escribe nada', () => {
    expect(SQL.estado).not.toMatch(/GSB-2026-/);
    expect(SQL.aplicar).not.toMatch(/GSB-2026-/);
    expect(SQL.estado).not.toMatch(/\b(insert|update|delete|create|drop|alter|grant|revoke)\b/i);
  });

  it('estado previo: NO APLICADA con todas las comprobaciones correctas', async () => {
    const bd = await copia();
    expect(await estado(bd)).toEqual({
      1: 'OK',
      2: 'ANTERIOR',
      3: 'ANTERIOR',
      4: 'OK',
      5: 'OK',
      99: 'NO APLICADA',
    });
  });

  it('17 aplica, verifica y deja la marca; 18 dice APLICADA; repetir 17 aborta sin cambios', async () => {
    const bd = await copia();
    const filas = await ejecutar(bd, SQL.aplicar);
    expect(filas.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(filas.map((f) => f.orden)).toEqual([1, 2, 3, 4, 5, 100]);
    expect(filas.at(-1)?.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect((await estado(bd))[99]).toBe('APLICADA');
    const marca = await consultar(
      bd,
      `select accion, entidad_id from gsb.auditoria order by id desc limit 1`,
    );
    expect(marca).toEqual([{ accion: 'aplicar_sql_17', entidad_id: VERSION }]);
    // Permisos efectivos sin cambios.
    const permisos = await consultar(
      bd,
      `select bool_and(not has_function_privilege('anon', oid, 'execute')
                       and has_function_privilege('authenticated', oid, 'execute')) as ok
       from pg_proc where oid in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)`,
    );
    expect(permisos).toEqual([{ ok: true }]);
    await abortaSinCambios(bd, SQL.aplicar, /ABORTADO.*ya está APLICADA/);
  });

  it('19 revierte a NO APLICADA y 17 puede volver a aplicarse', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    const filas = await ejecutar(bd, SQL.revertir);
    expect(filas.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(filas.at(-1)?.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect((await estado(bd))[99]).toBe('NO APLICADA');
    await abortaSinCambios(bd, SQL.revertir, /ABORTADO.*NO está aplicada/);
    expect((await ejecutar(bd, SQL.aplicar)).at(-1)?.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
  });

  it('17 aborta sin cambios en una base sin SQL 13 o ajena', async () => {
    const bd = await copia();
    await consultar(bd, `alter table gsb.copias_clave_publica rename to otra_tabla`);
    expect((await estado(bd))[99]).toBe('DESCONOCIDO');
    await abortaSinCambios(bd, SQL.aplicar, /ABORTADO: esta base no es/);
    // Sin sustituir current_database(): la base de pruebas no se llama «postgres».
    const bd2 = await copia();
    await abortaSinCambios(bd2, leer(SALIDAS.aplicar), /ABORTADO: esta base no es/);
  });

  it('17 aborta si una función tiene un cuerpo desconocido', async () => {
    const bd = await copia();
    await consultar(
      bd,
      `create or replace function api.revocar_rol(p_usuario uuid) returns void
       language plpgsql security definer set search_path = '' as $$ begin null; end $$`,
    );
    expect((await estado(bd))[3]).toBe('DESCONOCIDO');
    expect((await estado(bd))[99]).toBe('DESCONOCIDO');
    await abortaSinCambios(bd, SQL.aplicar, /ABORTADO.*estado previo es DESCONOCIDO/);
  });

  it('17 funciona igual con fines de línea CRLF (copiado desde Windows)', async () => {
    const bd = await copia();
    const filas = await ejecutar(bd, crlf(SQL.aplicar));
    expect(filas.at(-1)?.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect((await estado(bd))[99]).toBe('APLICADA');
  });

  it('tras 17, la revocación cruzada ya no puede dejar sin administración', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    const segundo = '00000000-0000-4000-8000-00000000a172';
    await consultar(
      bd,
      `insert into auth.users (id, email) values ('${segundo}', 'admin2.prueba17@ejemplo.invalid');
       insert into gsb.miembros_equipo (usuario_id, rol) values ('${segundo}', 'administrador')`,
    );
    const sesion = async (yo: string) => {
      const c = new pg.Client({ connectionString: urlParaBd(bd) });
      await c.connect();
      await c.query('begin; set local role authenticated');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: yo, role: 'authenticated', aal: 'aal2' }),
      ]);
      return c;
    };
    const a = await sesion(ADMIN);
    const b = await sesion(segundo);
    await a.query('select api.revocar_rol($1)', [segundo]);
    const pendiente = b.query('select api.revocar_rol($1)', [ADMIN]).then(
      () => null,
      (e: Error) => e.message,
    );
    await new Promise((r) => setTimeout(r, 200));
    await a.query('commit');
    expect(await pendiente).toMatch(/reservada a administradores/);
    await b.query('rollback');
    await a.end();
    await b.end();
    expect(
      await consultar(
        bd,
        `select usuario_id from gsb.miembros_equipo where activo and rol = 'administrador'`,
      ),
    ).toEqual([{ usuario_id: ADMIN }]);
  });
});
