import { readdir } from 'node:fs/promises';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { URL_ADMIN, prepararBd, urlParaBd } from '../../scripts/db/preparar-bd.mjs';

const BDS_TEMPORALES = ['gsb_repro_a', 'gsb_repro_b', 'gsb_concurrencia'];

afterAll(async () => {
  const c = new pg.Client({ connectionString: URL_ADMIN });
  await c.connect();
  for (const bd of BDS_TEMPORALES) await c.query(`drop database if exists ${bd} with (force)`);
  await c.end();
});

/** Huella del esquema: todo lo que define el comportamiento (sin valores aleatorios). */
// Nota: el orden de cada apartado se normaliza en huella(); "order by 1" no ordena en un agregado.
const HUELLA = `
select jsonb_build_object(
  'columnas', (select jsonb_agg(concat_ws(' ', table_schema, table_name, column_name, data_type, udt_name, is_nullable, column_default) order by 1)
               from information_schema.columns where table_schema in ('gsb', 'api')),
  'restricciones', (select jsonb_agg(conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid) order by 1)
               from pg_constraint where connamespace = 'gsb'::regnamespace),
  'indices', (select jsonb_agg(indexdef order by indexdef) from pg_indexes where schemaname = 'gsb'),
  'politicas', (select jsonb_agg(concat_ws(' ', schemaname, tablename, policyname, cmd, roles::text, qual, with_check) order by 1)
               from pg_policies where schemaname in ('gsb', 'storage')),
  'funciones', (select jsonb_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || p.prosecdef || ' ' || coalesce(p.proconfig::text, '') || ' ' || coalesce(p.proacl::text, '') order by 1)
               from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)),
  'disparadores', (select jsonb_agg(tgrelid::regclass::text || ' ' || pg_get_triggerdef(oid) order by 1)
               from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'gsb.%'),
  'privilegios', (select jsonb_agg(concat_ws(' ', table_name, grantee, privilege_type) order by 1)
               from information_schema.role_table_grants where table_schema = 'gsb'),
  'rls', (select jsonb_agg(relname || ' ' || relrowsecurity order by 1) from pg_class where relnamespace = 'gsb'::regnamespace and relkind = 'r'),
  'tipos', (select jsonb_agg(t.typname || ' ' || e.enumlabel order by t.typname, e.enumsortorder)
               from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typnamespace = 'gsb'::regnamespace),
  'categorias', (select jsonb_agg(slug || ' ' || nombre || ' ' || orden order by orden) from gsb.categorias),
  'configuracion', (select jsonb_agg(clave || ' ' || case when clave = 'sal_seudonimizacion' then 'ALEATORIA' else valor::text end order by clave) from gsb.configuracion),
  'buckets', (select jsonb_agg(id || ' ' || public || ' ' || file_size_limit order by id) from storage.buckets)
) as h`;

async function huella(bd: string) {
  const c = new pg.Client({ connectionString: urlParaBd(bd) });
  await c.connect();
  const r = await c.query(HUELLA);
  await c.end();
  // Cada apartado se ordena aquí: la comparación no depende del orden físico del catálogo.
  const h = r.rows[0].h as Record<string, string[] | null>;
  return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v ? [...v].sort() : v]));
}

describe('reproducibilidad de las migraciones', () => {
  it('las migraciones tienen nombres con marca de tiempo, únicos y ordenados', async () => {
    const archivos = (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql'));
    expect(archivos.length).toBeGreaterThanOrEqual(4);
    for (const f of archivos) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    const marcas = archivos.map((f) => f.slice(0, 14));
    expect(new Set(marcas).size).toBe(marcas.length);
    expect([...marcas].sort()).toEqual(marcas);
  });

  it('dos bases de datos creadas desde cero son idénticas', async () => {
    await prepararBd('gsb_repro_a');
    await prepararBd('gsb_repro_b');
    const [a, b] = await Promise.all([huella('gsb_repro_a'), huella('gsb_repro_b')]);
    expect(Object.keys(a)).toHaveLength(12);
    for (const k of Object.keys(a)) expect(a[k], k).not.toBeNull();
    expect(a).toEqual(b);
  });

  it('la sal de seudonimización es distinta en cada instalación', async () => {
    const leer = async (bd: string) => {
      const c = new pg.Client({ connectionString: urlParaBd(bd) });
      await c.connect();
      const r = await c.query(
        `select valor #>> '{}' as v from gsb.configuracion where clave = 'sal_seudonimizacion'`,
      );
      await c.end();
      return r.rows[0].v as string;
    };
    const [a, b] = await Promise.all([leer('gsb_repro_a'), leer('gsb_repro_b')]);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });
});

describe('concurrencia', () => {
  async function comoServicio<T>(pool: pg.Pool, sql: string, params: unknown[] = []): Promise<T[]> {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('set local role service_role');
      const r = await c.query(sql, params);
      await c.query('commit');
      return r.rows as T[];
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
  }

  it('20 conexiones simultáneas generan 200 códigos públicos únicos y consecutivos', async () => {
    await prepararBd('gsb_concurrencia');
    const pool = new pg.Pool({ connectionString: urlParaBd('gsb_concurrencia'), max: 20 });
    try {
      const tareas = Array.from({ length: 20 }, async (_, hilo) => {
        const codigos: string[] = [];
        for (let i = 0; i < 10; i++) {
          const [fila] = await comoServicio<{ codigo_publico: string }>(
            pool,
            `select codigo_publico from gsb.registrar_incidencia('PRUEBA concurrencia ${hilo}-${i}',
               'PRUEBA: incidencia sintética de concurrencia', 40.67, -4.09, '{otras}')`,
          );
          codigos.push(fila!.codigo_publico);
        }
        return codigos;
      });
      const codigos = (await Promise.all(tareas)).flat();
      expect(codigos).toHaveLength(200);
      expect(new Set(codigos).size).toBe(200);
      const numeros = codigos.map((c) => Number(c.split('-')[2])).sort((a, b) => a - b);
      expect(numeros[0]).toBe(1);
      expect(numeros[199]).toBe(200);
      const [{ n }] = (await comoServicio<{ n: number }>(
        pool,
        `select count(distinct codigo_seguimiento_hash)::int as n from gsb.incidencias`,
      ).catch(async () => {
        const c = await pool.connect();
        const r = await c.query(
          `select count(distinct codigo_seguimiento_hash)::int as n from gsb.incidencias`,
        );
        c.release();
        return r.rows as { n: number }[];
      })) as [{ n: number }];
      expect(n).toBe(200);
    } finally {
      await pool.end();
    }
  });

  it('con 12 subidas simultáneas a la misma incidencia solo se aceptan 6 fotos', async () => {
    const pool = new pg.Pool({ connectionString: urlParaBd('gsb_concurrencia'), max: 12 });
    try {
      const [{ incidencia_id }] = (await comoServicio<{ incidencia_id: string }>(
        pool,
        `select incidencia_id from gsb.registrar_incidencia('PRUEBA fotos simultáneas',
           'PRUEBA: incidencia sintética de concurrencia', 40.67, -4.09, '{otras}')`,
      )) as [{ incidencia_id: string }];
      const resultados = await Promise.allSettled(
        Array.from({ length: 12 }, (_, i) =>
          comoServicio(pool, `select gsb.registrar_foto($1, $2)`, [
            incidencia_id,
            `q/simultanea-${i}.jpg`,
          ]),
        ),
      );
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(6);
      const rechazadas = resultados.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      expect(rechazadas).toHaveLength(6);
      for (const r of rechazadas) expect(String(r.reason)).toMatch(/máximo de 6/);
    } finally {
      await pool.end();
    }
  });
});
