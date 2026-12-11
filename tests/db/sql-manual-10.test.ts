/**
 * GSB-131 · Pruebas de los SQL manuales 10 (aplicar), 11 (estado, solo lectura) y 12 (revertir)
 * de la migración 20261207100000 (conservación y credencial de copias).
 *
 * Cada escenario usa una COPIA local con datos FICTICIOS y SQL 07 aplicada. La
 * compatibilidad depende de metadatos invariantes, nunca de incidencias concretas.
 * El nombre de base se sustituye por true, porque cada copia local tiene un nombre propio;
 * otra prueba verifica el rechazo sin esa sustitución. La identidad externa del proyecto
 * requiere comprobar el panel o la conexión: los metadatos no distinguen una copia exacta.
 * Cada copia usa además un rol propio porque los roles pertenecen a todo el servidor.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { URL_ADMIN, listarMigraciones, urlParaBd } from '../../scripts/db/preparar-bd.mjs';
// @ts-expect-error -- módulo JavaScript sin tipos
import * as generador10 from '../../scripts/sql-manual/generar-10.mjs';

const { ESTADO_CIFRADO, MIGRACION_CIFRADO, SALIDAS, generar } = generador10;

const PLANTILLA = 'gsb_m10_plantilla';
const ADMIN = '00000000-0000-4000-8000-00000000a101';
const leer = (r: string) => readFileSync(r, 'utf8');
const ORIGINALES = {
  aplicar: leer('supabase/manual/10-conservacion-y-copias.sql'),
  estado: leer('supabase/manual/11-estado-migracion-10.sql'),
  revertir: leer('supabase/manual/12-reversion-10.sql'),
};
const rol = (bd: string) => `copias_${bd}`;
const md5 = (x: string) => createHash('md5').update(x, 'utf8').digest('hex');
// Cuerpos de la migración que contienen el nombre del rol: al sustituirlo, cambia su huella MD5.
const CUERPOS_CON_ROL = [
  leer('supabase/migrations/20261207100000_conservacion_y_copias.sql'),
  leer('supabase/migrations/20261208100000_copias_cifrado_en_origen.sql'),
]
  .flatMap((m) => m.split('$$').filter((_, i) => i % 2 === 1))
  .filter((c) => c.includes('gsb_copias'));
const conRol = (s: string, bd: string) =>
  CUERPOS_CON_ROL.reduce(
    (t, c) => t.replaceAll(md5(c), md5(c.replaceAll('gsb_copias', rol(bd)))),
    s.replaceAll('gsb_copias', rol(bd)),
  );
const local = (s: string, bd: string) =>
  conRol(s, bd).replaceAll("current_database() = 'postgres'", 'true');
const SQL = (bd: string) => ({
  aplicar: local(ORIGINALES.aplicar, bd),
  estado: local(ORIGINALES.estado, bd),
  revertir: local(ORIGINALES.revertir, bd),
});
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
  const filas = await ejecutar(bd, SQL(bd).estado);
  return Object.fromEntries(filas.map((f) => [Number(f.orden), String(f.resultado)]));
}

async function copia(): Promise<string> {
  contador += 1;
  const bd = `gsb_m10_${process.pid}_${contador}`;
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${bd} with (force)`);
    await c.query(`create database ${bd} template ${PLANTILLA}`);
  });
  creadas.push(bd);
  return bd;
}

/** Resumen de todo lo que no debe cambiar cuando 10 aborta. */
async function instantanea(bd: string) {
  return consultar(
    bd,
    `select (select md5(string_agg(i::text, '|' order by i.id)) from gsb.incidencias i) as inc,
            (select md5(string_agg(a::text, '|' order by a.id)) from gsb.auditoria a) as aud,
            (select md5(string_agg(x::text, '|' order by x.clave)) from gsb.configuracion x) as cfg,
            (select count(*) from pg_roles where rolname = '${rol(bd)}') as rol,
            to_regprocedure('gsb.copias_tablas_sin_politica()') is not null as funcion,
            md5((select prosrc from pg_proc where oid = 'gsb.purgar_datos_caducados()'::regprocedure)) as purga`,
  );
}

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
      ...(await listarMigraciones()).filter(
        // Estado de producción: sin P-37 ni las migraciones desde 20261207100000 (GSB-139 incluida).
        (f: string) => !f.includes('20261205120000') && f.split('/').pop()! < '20261207100000',
      ),
    ];
    for (const a of archivos) await c.query(leer(a));
    await c.query(`
      insert into auth.users (id, email) values ('${ADMIN}', 'admin.prueba@ejemplo.invalid');
      insert into gsb.miembros_equipo (usuario_id, rol) values ('${ADMIN}', 'administrador');
      insert into auth.mfa_factors values
        ('00000000-0000-4000-8000-0000000001f1', '${ADMIN}', 'verified', 'totp');`);
    await c.query('set role service_role');
    for (const [titulo, contacto] of [
      ['PRUEBA 1', false],
      ['PRUEBA 2', true],
      ['PRUEBA 3', false],
    ] as const) {
      await c.query(
        `select * from gsb.registrar_incidencia(p_titulo => $1, p_descripcion => 'PRUEBA: SQL manual 10',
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

describe('SQL manual 10/11/12 (GSB-131)', () => {
  it('los archivos del repositorio están al día con el generador', () => {
    const generados = generar() as Record<string, string>;
    for (const ruta of Object.values(SALIDAS) as string[]) {
      expect(generados[ruta]).toBe(leer(ruta));
    }
  });

  it('ejecución correcta: NO APLICADA → 10 (todo OK) → APLICADA, sin activar nada', async () => {
    const bd = await copia();
    const antes = await estado(bd);
    expect(antes[99]).toBe('NO APLICADA');
    expect(antes[12]).toBe('NINGUNO');
    expect(antes[15]).toBe('no');

    const r = await ejecutar(bd, SQL(bd).aplicar);
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(r.at(-1)!.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect(r).toHaveLength(28);

    const despues = await estado(bd);
    expect(despues[99]).toBe('APLICADA');
    expect(despues[7]).toBe('OK');
    expect(despues[8]).toBe('sin activar (nologin)');
    expect(despues[12]).toBe('NINGUNO');
    expect(despues[16]).toBe('1 / 0');
    expect(despues[17]).toMatch(/^OK [0-9a-f]{32}$/);
    expect(despues[11]).toMatch(/auditoria_dias=1095 sin aprobar/);
    expect(despues[18]).toBe('no');
  });

  it('11 es una sola consulta y funciona en una transacción READ ONLY', async () => {
    const bd = await copia();
    await conBd(bd, async (c) => {
      await c.query('begin transaction read only');
      const r = await c.query(SQL(bd).estado);
      await c.query('rollback');
      expect(r.rows.at(-1).resultado).toBe('NO APLICADA');
    });
  });

  it('aplicación única: una segunda ejecución aborta sin tocar nada', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL(bd).aplicar);
    await abortaSinCambios(bd, SQL(bd).aplicar, /ABORTADO.*ya está APLICADA/);
    expect((await estado(bd))[16]).toBe('1 / 0');
  });

  it('el nombre de base ajeno o una función base alterada abortan sin tocar nada', async () => {
    const bd = await copia();
    await abortaSinCambios(bd, conRol(ORIGINALES.aplicar, bd), /ABORTADO: metadatos incompatibles/);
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
          `update gsb.auditoria set detalles = $1::jsonb where accion = 'aplicar_sql_10'`,
          [detalles],
        );
      });
      const e = await estado(bd);
      expect(e[99]).toBe('INESPERADO');
      expect(e[17]).toBe(esperado);
      await abortaSinCambios(bd, SQL(bd).revertir, /solo se revierte desde el estado APLICADA/);
    }
  });

  it('una base vacía, una tabla ausente, RLS o permisos base alterados fallan cerrados', async () => {
    const vacia = await copia();
    await conBd(vacia, (c) => c.query('drop schema gsb cascade; drop schema api cascade'));
    await expect(ejecutar(vacia, SQL(vacia).aplicar)).rejects.toThrow(
      /ABORTADO: metadatos incompatibles/,
    );
    for (const cambio of [
      'drop table gsb.categorias cascade',
      'alter table gsb.categorias drop column descripcion',
      'alter table gsb.categorias alter column descripcion type varchar(500)',
      'alter table gsb.categorias disable row level security',
      'grant execute on function gsb.cerrar_fotos_incidencia() to anon',
      'revoke execute on function gsb.foto_publica_retirable(text) from authenticated',
      'revoke execute on function api.retirar_publicacion(uuid,text) from authenticated',
      'alter function gsb.cerrar_fotos_incidencia() security invoker',
      'alter function gsb.cerrar_fotos_incidencia() owner to service_role',
      'alter function gsb.cerrar_fotos_incidencia() set search_path = public',
    ]) {
      const bd = await copia();
      await conBd(bd, (c) => c.query(cambio));
      await abortaSinCambios(bd, SQL(bd).aplicar, /ABORTADO: metadatos incompatibles/);
      expect((await estado(bd))[99]).toBe('BASE INCORRECTA');
    }
  });

  it('sin incidencias tras la limpieza conserva aplicación y reversión válidas', async () => {
    const bd = await copia();
    await conBd(bd, (c) =>
      c.query(
        'set session_replication_role = replica; truncate gsb.incidencias cascade; set session_replication_role = origin',
      ),
    );
    expect((await estado(bd))[99]).toBe('NO APLICADA');
    expect((await ejecutar(bd, SQL(bd).aplicar)).every((f) => f.resultado === 'OK')).toBe(true);
    expect((await estado(bd))[99]).toBe('APLICADA');
    expect((await ejecutar(bd, SQL(bd).revertir)).every((f) => f.resultado === 'OK')).toBe(true);
    expect((await estado(bd))[99]).toBe('NO APLICADA (revertida)');
  });

  it('un plazo ya aprobado aborta: la aplicación no puede activar purgas', async () => {
    const bd = await copia();
    await conBd(bd, (c) =>
      c.query(`update gsb.configuracion set aprobado_por_vxg = true
               where clave = 'conservacion_contactos_dias'`),
    );
    await abortaSinCambios(bd, SQL(bd).aplicar, /ABORTADO.*plazos de conservación aprobados/);
  });

  it('un rol gsb_copias creado de antemano da INESPERADO y aborta', async () => {
    const bd = await copia();
    await conBd(bd, (c) => c.query(`create role ${rol(bd)} nologin`));
    expect((await estado(bd))[99]).toBe('INESPERADO');
    await abortaSinCambios(bd, SQL(bd).aplicar, /ABORTADO.*estado previo es INESPERADO/);
  });

  it('un privilegio indebido detectado antes del COMMIT hace ROLLBACK de todo', async () => {
    const bd = await copia();
    // Una función de escritura ejecutable por PUBLIC: gsb_copias podría usarla. Debe abortar.
    await conBd(bd, (c) =>
      c.query(`create function gsb.prueba_escritura() returns void language sql
               security definer set search_path = '' as $$ select $$;
               grant execute on function gsb.prueba_escritura() to public;`),
    );
    await abortaSinCambios(
      bd,
      SQL(bd).aplicar,
      /ABORTADO \(ROLLBACK completo\)\. Verificaciones fallidas:.*funciones: gsb\.prueba_escritura/,
    );
    expect((await estado(bd))[99]).toBe('NO APLICADA');
  });

  it('una política ajena que concede algo a gsb_copias hace ROLLBACK', async () => {
    const bd = await copia();
    const sql = SQL(bd).aplicar.replace(
      '-- <<< FIN DE LA MIGRACIÓN',
      `create policy prueba_extra on gsb.incidencias for select to ${rol(bd)} using (true);
-- <<< FIN DE LA MIGRACIÓN`,
    );
    await abortaSinCambios(bd, sql, /ABORTADO \(ROLLBACK completo\)\. Verificaciones fallidas/);
  });

  it('un cambio en pg_cron o en los datos durante la intervención hace ROLLBACK', async () => {
    const bd = await copia();
    const sql = SQL(bd).aplicar.replace(
      '-- <<< FIN DE LA MIGRACIÓN',
      `update gsb.configuracion set valor = '999' where clave = 'conservacion_contactos_dias';
-- <<< FIN DE LA MIGRACIÓN`,
    );
    await abortaSinCambios(bd, sql, /configuración previa sin cambios/);
  });

  it('finales de línea: los tres archivos con CRLF y funciones guardadas con CRLF', async () => {
    const bd = await copia();
    // En producción el Editor puede haber guardado la función previa con CRLF (GSB-088).
    await conBd(bd, async (c) => {
      const def = (
        await c.query(`select pg_get_functiondef('gsb.impedir_modificacion()'::regprocedure) as d`)
      ).rows[0].d as string;
      await c.query(def.replace(/\n/g, '\r\n'));
    });
    expect((await estado(bd))[99]).toBe('NO APLICADA');
    expect((await ejecutar(bd, crlf(SQL(bd).estado))).at(-1)!.resultado).toBe('NO APLICADA');
    const r = await ejecutar(bd, crlf(SQL(bd).aplicar));
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect((await estado(bd))[99]).toBe('APLICADA');
    const rv = await ejecutar(bd, crlf(SQL(bd).revertir));
    expect(rv.filter((f) => f.resultado !== 'OK')).toEqual([]);
  });

  it('un cambio real en una función (no de finales de línea) da INESPERADO', async () => {
    const bd = await copia();
    await conBd(bd, async (c) => {
      const def = (
        await c.query(
          `select pg_get_functiondef('gsb.purgar_datos_caducados()'::regprocedure) as d`,
        )
      ).rows[0].d as string;
      await c.query(def.replace('begin', 'begin\n  perform 1;'));
    });
    expect((await estado(bd))[99]).toBe('INESPERADO');
  });

  it('respuesta perdida tras el COMMIT: 11 dice APLICADA y 10 no se repite', async () => {
    const bd = await copia();
    await conBd(bd, async (c) => {
      // Se ejecuta y se corta la conexión sin leer el resultado final.
      await c.query(SQL(bd).aplicar);
    });
    expect((await estado(bd))[99]).toBe('APLICADA');
    await abortaSinCambios(bd, SQL(bd).aplicar, /ya está APLICADA/);
  });

  it('reversión: APLICADA → 12 → NO APLICADA (revertida) → 10 de nuevo', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL(bd).aplicar);
    const rv = await ejecutar(bd, SQL(bd).revertir);
    expect(rv.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(rv.at(-1)!.comprobacion).toBe('REVERSIÓN COMPLETADA');
    const e = await estado(bd);
    expect(e[99]).toBe('NO APLICADA (revertida)');
    expect(e[7]).toBe('AUSENTE');
    const r = await ejecutar(bd, SQL(bd).aplicar);
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect((await estado(bd))[16]).toBe('2 / 1');
  });

  it('12 solo revierte desde APLICADA y no si un plazo nuevo está aprobado', async () => {
    const bd = await copia();
    await abortaSinCambios(bd, SQL(bd).revertir, /solo se revierte desde el estado APLICADA/);
    await ejecutar(bd, SQL(bd).aplicar);
    await conBd(bd, (c) =>
      c.query(`update gsb.configuracion set aprobado_por_vxg = true
               where clave = 'conservacion_auditoria_dias'`),
    );
    await abortaSinCambios(bd, SQL(bd).revertir, /un plazo nuevo está aprobado/);
  });

  it('GSB-148: tras el cifrado en origen, 11 lo distingue y 10 y 12 abortan sin tocar nada', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL(bd).aplicar);
    // La migración 20261208100000 tal cual (las pruebas de 13/14/15 están en sql-manual-13.test.ts).
    await conBd(bd, (c) => c.query(conRol(leer(MIGRACION_CIFRADO), bd)));
    const e = await estado(bd);
    expect(e[99]).toBe(ESTADO_CIFRADO);
    expect(e[4]).toMatch(/^OK \(cifrado en origen/);
    expect(e[7]).toMatch(/^OK \(cifrado en origen/);
    expect(e[9]).toBe('0 / 15 / 0');
    expect(e[18]).toBe('sí');
    await abortaSinCambios(
      bd,
      SQL(bd).aplicar,
      /ya está APLICADA y también la de cifrado en origen/,
    );
    await abortaSinCambios(bd, SQL(bd).revertir, /revertirla antes con 15-reversion-13\.sql/);
    // Si gsb_copias recupera la lectura en claro, deja de ser un estado válido.
    await conBd(bd, (c) => c.query(`grant select on gsb.contactos to ${rol(bd)}`));
    expect((await estado(bd))[99]).toBe('INESPERADO');
  });
});
