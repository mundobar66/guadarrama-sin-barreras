/**
 * GSB-148 · Pruebas de los SQL manuales 13 (aplicar), 14 (estado, solo lectura) y 15 (revertir)
 * de la migración 20261208100000 (copias cifradas en origen).
 *
 * Plantilla local con datos FICTICIOS y SQL 10 APLICADA mediante el archivo 10.
 * La compatibilidad es estructural, independiente de incidencias; la identidad externa se
 * verifica aparte en el panel o la conexión. El nombre de base se sustituye por true y cada
 * copia usa un rol propio, porque los roles son de todo el servidor.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { URL_ADMIN, listarMigraciones, urlParaBd } from '../../scripts/db/preparar-bd.mjs';
// @ts-expect-error -- módulo JavaScript sin tipos
import { ESTADO_CIFRADO } from '../../scripts/sql-manual/generar-10.mjs';
// @ts-expect-error -- módulo JavaScript sin tipos
import { SALIDAS, generar } from '../../scripts/sql-manual/generar-13.mjs';

const PLANTILLA = 'gsb_m13_plantilla';
const ADMIN = '00000000-0000-4000-8000-00000000a131';
const leer = (r: string) => readFileSync(r, 'utf8');
const ORIGINALES = {
  sql10: leer('supabase/manual/10-conservacion-y-copias.sql'),
  estado10: leer('supabase/manual/11-estado-migracion-10.sql'),
  revertir10: leer('supabase/manual/12-reversion-10.sql'),
  aplicar: leer('supabase/manual/13-cifrado-en-origen.sql'),
  estado: leer('supabase/manual/14-estado-migracion-13.sql'),
  revertir: leer('supabase/manual/15-reversion-13.sql'),
  consistencia: leer('supabase/manual/16-consistencia-fotos-copias.sql'),
};
const md5 = (x: string) => createHash('md5').update(x, 'utf8').digest('hex');
// Cuerpos que contienen el nombre del rol: al sustituirlo, cambia su huella MD5.
const CUERPOS_CON_ROL = [
  leer('supabase/migrations/20261207100000_conservacion_y_copias.sql'),
  leer('supabase/migrations/20261208100000_copias_cifrado_en_origen.sql'),
]
  .flatMap((m) => m.split('$$').filter((_, i) => i % 2 === 1))
  .filter((c) => c.includes('gsb_copias'));
const conRol = (s: string, rol: string) =>
  CUERPOS_CON_ROL.reduce(
    (t, c) => t.replaceAll(md5(c), md5(c.replaceAll('gsb_copias', rol))),
    s.replaceAll('gsb_copias', rol),
  );
const local = (s: string, rol: string) =>
  conRol(s, rol).replaceAll("current_database() = 'postgres'", 'true');
const rol = (bd: string) => `copias_${bd}`;
const SQL = (bd: string) =>
  Object.fromEntries(Object.entries(ORIGINALES).map(([k, v]) => [k, local(v, rol(bd))])) as Record<
    keyof typeof ORIGINALES,
    string
  >;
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

async function tabla(bd: string, sql: string): Promise<Record<number, string>> {
  const filas = await ejecutar(bd, sql);
  return Object.fromEntries(filas.map((f) => [Number(f.orden), String(f.resultado)]));
}
const estado = (bd: string) => tabla(bd, SQL(bd).estado);
const estado10 = (bd: string) => tabla(bd, SQL(bd).estado10);

/** Copia de la plantilla (estado previo a 10) con SQL 10 aplicada mediante el propio archivo 10. */
async function copia(): Promise<string> {
  contador += 1;
  const bd = `gsb_m13_${process.pid}_${contador}`;
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${bd} with (force)`);
    await c.query(`create database ${bd} template ${PLANTILLA}`);
  });
  creadas.push(bd);
  const r = await ejecutar(bd, SQL(bd).sql10);
  if (r.at(-1)?.comprobacion !== 'INTERVENCIÓN COMPLETADA') throw new Error('SQL 10 no aplicada');
  return bd;
}

/** Resumen de todo lo que no debe cambiar cuando un SQL aborta. */
async function instantanea(bd: string) {
  return consultar(
    bd,
    `select (select md5(string_agg(i::text, '|' order by i.id)) from gsb.incidencias i) as inc,
            (select md5(string_agg(a::text, '|' order by a.id)) from gsb.auditoria a) as aud,
            (select md5(string_agg(x::text, '|' order by x.clave)) from gsb.configuracion x) as cfg,
            (select rolcanlogin from pg_roles where rolname = '${rol(bd)}') as login,
            to_regclass('gsb.copias_clave_publica') is not null as tabla,
            to_regprocedure('gsb.copias_tablas_sin_politica()') is not null as funcion,
            (select count(*) from pg_policy where polname = 'copias_lectura') as politicas,
            md5((select prosrc from pg_proc where oid = to_regprocedure('gsb.activar_credencial_copias()'))) as activar`,
  );
}

async function abortaSinCambios(bd: string, sql: string, mensaje: RegExp) {
  const antes = await instantanea(bd);
  await expect(ejecutar(bd, sql)).rejects.toThrow(mensaje);
  expect(await instantanea(bd)).toEqual(antes);
}
const sinFallos = (r: Fila[]) => r.filter((f) => f.resultado !== 'OK');

beforeAll(async () => {
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${PLANTILLA} with (force)`);
    await c.query(`create database ${PLANTILLA}`);
  });
  await conBd(PLANTILLA, async (c) => {
    const archivos = [
      'supabase/pruebas/entorno-supabase.sql',
      ...(await listarMigraciones()).filter(
        (f: string) => !f.includes('20261205120000') && f.split('/').pop()! < '20261207100000',
      ),
    ];
    for (const a of archivos) await c.query(leer(a));
    await c.query(`
      insert into auth.users (id, email) values ('${ADMIN}', 'admin.prueba13@ejemplo.invalid');
      insert into gsb.miembros_equipo (usuario_id, rol) values ('${ADMIN}', 'administrador');
      insert into auth.mfa_factors values
        ('00000000-0000-4000-8000-0000000013f1', '${ADMIN}', 'verified', 'totp');`);
    await c.query('set role service_role');
    for (const [titulo, contacto] of [
      ['PRUEBA 1', false],
      ['PRUEBA 2', true],
    ] as const) {
      await c.query(
        `select * from gsb.registrar_incidencia(p_titulo => $1, p_descripcion => 'PRUEBA: SQL manual 13',
           p_lat => 40.672, p_lng => -4.089, p_categorias => '{aceras-pavimentos}',
           p_perfiles => '{movilidad_reducida}', p_foto_no_aportada => true,
           p_contacto_nombre => $2, p_contacto_email => $3, p_consentimiento => $4)`,
        [
          titulo,
          contacto ? 'Persona de prueba' : null,
          contacto ? 'prueba@ejemplo.invalid' : null,
          contacto,
        ],
      );
    }
    await c.query('reset role');
    await c.query(`set session_replication_role = replica;
      update gsb.incidencias set estado = 'rechazada', cerrada_en = now(),
             creada_en = '2026-12-03 13:41:11.86226+00' where codigo_publico = 'GSB-2026-000001';
      update gsb.incidencias set estado = 'rechazada', cerrada_en = now()
       where codigo_publico = 'GSB-2026-000002';
      set session_replication_role = origin;`);
  });
}, 120_000);

afterAll(async () => {
  await conAdmin(async (c) => {
    for (const bd of [...creadas, PLANTILLA]) {
      await c.query(`drop database if exists ${bd} with (force)`);
    }
    for (const bd of creadas) await c.query(`drop role if exists ${rol(bd)}`);
  });
});

describe('SQL manual 13/14/15 (GSB-148)', () => {
  it('los archivos del repositorio están al día con el generador', () => {
    const generados = generar() as Record<string, string>;
    for (const ruta of Object.values(SALIDAS) as string[]) {
      expect(generados[ruta]).toBe(leer(ruta));
    }
  });

  it('ejecución correcta: NO APLICADA → 13 (todo OK) → APLICADA, sin activar nada', async () => {
    const bd = await copia();
    const antes = await estado(bd);
    expect(antes[99]).toBe('NO APLICADA');
    expect(antes[2]).toBe('APLICADA');
    expect(antes[9]).toBe('lectura de tablas en claro (estado de SQL 10)');

    const r = await ejecutar(bd, SQL(bd).aplicar);
    expect(sinFallos(r)).toEqual([]);
    expect(r.at(-1)!.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect(r).toHaveLength(24);

    const e = await estado(bd);
    expect(e[99]).toBe('APLICADA');
    expect(e[2]).toBe(ESTADO_CIFRADO);
    expect(e[7]).toBe('OK');
    expect(e[8]).toBe('OK');
    expect(e[9]).toBe('OK');
    expect(e[10]).toBe('sin activar (nologin)');
    expect(e[11]).toBe('sin establecer');
    expect(e[13]).toBe('1 / 0');
    expect(e[14]).toMatch(/^OK [0-9a-f]{32}$/);
    expect((await estado10(bd))[99]).toBe(ESTADO_CIFRADO);
    // gsb_copias ya no lee nada en claro.
    const [{ n }] = (await consultar(
      bd,
      `select count(*)::int as n from pg_class c where c.relnamespace = 'gsb'::regnamespace
        and has_table_privilege('${rol(bd)}', c.oid, 'select')`,
    )) as [{ n: number }];
    expect(n).toBe(0);
  });

  it('14 es una sola consulta y funciona en una transacción READ ONLY', async () => {
    const bd = await copia();
    await conBd(bd, async (c) => {
      await c.query('begin transaction read only');
      const r = await c.query(SQL(bd).estado);
      await c.query('rollback');
      expect(r.rows.at(-1).resultado).toBe('NO APLICADA');
    });
  });

  it('aplicación única: una segunda ejecución aborta; 10 y 12 también abortan', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL(bd).aplicar);
    await abortaSinCambios(bd, SQL(bd).aplicar, /ABORTADO.*ya está APLICADA/);
    await abortaSinCambios(bd, SQL(bd).sql10, /también la de cifrado en origen/);
    await abortaSinCambios(bd, SQL(bd).revertir10, /revertirla antes con 15-reversion-13/);
    expect((await estado(bd))[13]).toBe('1 / 0');
  });

  it('sin SQL 10 aplicada: REQUIERE SQL 10 y aborta', async () => {
    const bd = await copia();
    expect(sinFallos(await ejecutar(bd, SQL(bd).revertir10))).toEqual([]);
    expect((await estado(bd))[99]).toBe('REQUIERE SQL 10');
    await abortaSinCambios(bd, SQL(bd).aplicar, /ejecutar antes 10-conservacion-y-copias/);
  });

  it('gsb_copias activado con el sistema anterior (lectura en claro): aborta', async () => {
    const bd = await copia();
    await conBd(bd, (c) => c.query(`alter role ${rol(bd)} with login password 'prueba-local'`));
    await abortaSinCambios(bd, SQL(bd).aplicar, /tiene inicio de sesión \(sistema anterior/);
  });

  it('el nombre de base ajeno o una función base alterada abortan sin tocar nada', async () => {
    const bd = await copia();
    await abortaSinCambios(
      bd,
      conRol(ORIGINALES.aplicar, rol(bd)),
      /ABORTADO: metadatos incompatibles/,
    );
    await conBd(bd, async (c) => {
      const def = (
        await c.query(
          "select pg_get_functiondef('gsb.cerrar_fotos_incidencia()'::regprocedure) as d",
        )
      ).rows[0].d as string;
      await c.query(def.replace('begin', 'begin\n  perform 1;'));
    });
    await abortaSinCambios(bd, SQL(bd).aplicar, /ABORTADO: metadatos incompatibles/);
    expect((await estado(bd))[99]).toBe('BASE INCORRECTA');
  });

  it('la marca MD5 incorrecta, ausente o JSON null bloquea APLICADA y reversión', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL(bd).aplicar);
    for (const [detalles, esperado] of [
      ['{"huella_migracion":"incorrecta"}', 'FALLO: incorrecta'],
      ['{}', 'sin marca'],
      ['{"huella_migracion":null}', 'sin marca'],
    ]) {
      await conBd(bd, async (c) => {
        await c.query('set session_replication_role = replica');
        await c.query(
          `update gsb.auditoria set detalles = $1::jsonb where accion = 'aplicar_sql_13'`,
          [detalles],
        );
      });
      const e = await estado(bd);
      expect(e[99]).toBe('INESPERADO');
      expect(e[14]).toBe(esperado);
      await abortaSinCambios(bd, SQL(bd).revertir, /solo se revierte desde el estado APLICADA/);
    }
  });

  it('sin incidencias y con SQL 17 aplicada mantiene estados y reversión compatibles', async () => {
    const bd = await copia();
    await conBd(bd, (c) =>
      c.query(
        'set session_replication_role = replica; truncate gsb.incidencias cascade; set session_replication_role = origin',
      ),
    );
    expect((await estado(bd))[99]).toBe('NO APLICADA');
    expect(sinFallos(await ejecutar(bd, SQL(bd).aplicar))).toEqual([]);
    await ejecutar(bd, leer('supabase/migrations/20261209100000_serializar_roles.sql'));
    expect((await estado(bd))[99]).toBe('APLICADA');
    expect((await estado10(bd))[99]).toBe(ESTADO_CIFRADO);
    expect(sinFallos(await ejecutar(bd, SQL(bd).revertir))).toEqual([]);
    expect((await estado(bd))[99]).toBe('NO APLICADA (revertida)');
    expect((await estado10(bd))[99]).toBe('APLICADA');
  });

  it('un privilegio indebido sobre la clave o una función hace ROLLBACK de todo', async () => {
    const bd = await copia();
    for (const extra of [
      'grant select on gsb.copias_clave_publica to anon;',
      'grant execute on function api.servidor_cifrar_para_copia(bytea) to authenticated;',
      `grant select on gsb.contactos to ${rol(bd)};`,
    ]) {
      const sql = SQL(bd).aplicar.replace(
        '-- <<< FIN DE LA MIGRACIÓN',
        `${extra}\n-- <<< FIN DE LA MIGRACIÓN`,
      );
      await abortaSinCambios(bd, sql, /ABORTADO \(ROLLBACK completo\)\. Verificaciones fallidas/);
    }
    expect((await estado(bd))[99]).toBe('NO APLICADA');
  });

  it('un cambio en los datos o en pg_cron durante la intervención hace ROLLBACK', async () => {
    const bd = await copia();
    const sql = SQL(bd).aplicar.replace(
      '-- <<< FIN DE LA MIGRACIÓN',
      `update gsb.configuracion set valor = '999' where clave = 'conservacion_contactos_dias';
-- <<< FIN DE LA MIGRACIÓN`,
    );
    await abortaSinCambios(bd, sql, /configuración sin cambios/);
  });

  it('finales de línea: los tres archivos con CRLF', async () => {
    const bd = await copia();
    expect((await ejecutar(bd, crlf(SQL(bd).estado))).at(-1)!.resultado).toBe('NO APLICADA');
    expect(sinFallos(await ejecutar(bd, crlf(SQL(bd).aplicar)))).toEqual([]);
    expect((await estado(bd))[99]).toBe('APLICADA');
    expect(sinFallos(await ejecutar(bd, crlf(SQL(bd).revertir)))).toEqual([]);
    expect((await estado(bd))[99]).toBe('NO APLICADA (revertida)');
  });

  it('reversión con clave y credencial activas: deja SQL 10 exacta y gsb_copias sin login', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL(bd).aplicar);
    // Clave ficticia insertada directamente (la validación de claves se prueba en copias-cifradas).
    await conBd(bd, async (c) => {
      await c.query(`insert into gsb.copias_clave_publica (clave_armada, clave_id)
                     values ('PRUEBA: no es una clave', '0123456789ABCDEF')`);
      await c.query('select gsb.activar_credencial_copias()');
    });
    const e = await estado(bd);
    expect(e[99]).toBe('APLICADA');
    expect(e[10]).toBe('ACTIVADO');
    expect(e[11]).toMatch(/^establecida: 0123456789ABCDEF \(/);

    const rv = await ejecutar(bd, SQL(bd).revertir);
    expect(sinFallos(rv)).toEqual([]);
    expect(rv.at(-1)!.comprobacion).toBe('REVERSIÓN COMPLETADA');
    const d = await estado(bd);
    expect(d[99]).toBe('NO APLICADA (revertida)');
    expect(d[10]).toBe('sin activar (nologin)');
    expect((await estado10(bd))[99]).toBe('APLICADA');

    // Se puede volver a aplicar.
    expect(sinFallos(await ejecutar(bd, SQL(bd).aplicar))).toEqual([]);
    expect((await estado(bd))[13]).toBe('2 / 1');
  });

  it('15 solo revierte desde APLICADA y no con una copia en curso', async () => {
    const bd = await copia();
    await abortaSinCambios(bd, SQL(bd).revertir, /solo se revierte desde el estado APLICADA/);
    await ejecutar(bd, SQL(bd).aplicar);
    await conBd(bd, async (c) => {
      await c.query(`insert into gsb.copias_clave_publica (clave_armada, clave_id)
                     values ('PRUEBA: no es una clave', '0123456789ABCDEF')`);
      const clave = (await c.query('select gsb.activar_credencial_copias() as k')).rows[0].k;
      const url = new URL(urlParaBd(bd));
      url.username = rol(bd);
      url.password = clave;
      // Sesión abierta de gsb_copias (simula una copia en curso).
      await conectar(url.toString(), async () => {
        await expect(ejecutar(bd, SQL(bd).revertir)).rejects.toThrow(/sesión abierta/);
      });
    });
  });

  it('16 (consistencia fotos ↔ Storage, solo lectura) detecta faltas y sobrantes públicos', async () => {
    const bd = await copia();
    const ver = async () => {
      const t = await tabla(bd, SQL(bd).consistencia);
      return [t[2], t[3], t[5], t[99]];
    };
    expect(await ver()).toEqual(['0 / 0', '0', '0', 'COHERENTE']);
    await conBd(bd, (c) =>
      c.query(`insert into storage.buckets (id, name) values
                 ('fotos-cuarentena', 'fotos-cuarentena'), ('fotos-publicas', 'fotos-publicas')
               on conflict do nothing;
               select gsb.registrar_foto((select id from gsb.incidencias order by creada_en limit 1),
                                         'prueba/foto-1.jpg', 'antes');`),
    );
    expect(await ver()).toEqual(['1 / 0', '1', '0', 'INCOHERENTE']);
    await conBd(bd, (c) =>
      c.query(`insert into storage.objects (bucket_id, name) values
                 ('fotos-cuarentena', 'prueba/foto-1.jpg'), ('fotos-publicas', 'prueba/foto-1.jpg')`),
    );
    expect(await ver()).toEqual(['1 / 0', '0', '1', 'REVISAR']);
    await conBd(bd, (c) =>
      c.query(`delete from storage.objects where bucket_id = 'fotos-publicas'`),
    );
    expect(await ver()).toEqual(['1 / 0', '0', '0', 'COHERENTE']);
    // Una sola consulta: funciona en una transacción READ ONLY.
    await conBd(bd, async (c) => {
      await c.query('begin transaction read only');
      await c.query(SQL(bd).consistencia);
      await c.query('rollback');
    });
  });
});
