/**
 * GSB-078 · Pruebas de los SQL manuales 07 (aplicar), 08 (estado, solo lectura) y 09 (revertir).
 *
 * Cada escenario trabaja en una COPIA de una base plantilla que reproduce el estado previo de
 * producción: todas las migraciones salvo 20261205100000, la huella de GSB-2026-000001 y 000002
 * (rechazadas, con una foto pendiente cada una), una incidencia pendiente, otra publicada con su
 * foto en fotos-publicas, un administrador con factor MFA y un rol que hereda de authenticated.
 * Todos los datos son FICTICIOS. Única diferencia con producción: la base local no se llama
 * «postgres», así que la condición current_database() = 'postgres' se sustituye por «true»
 * (hay una prueba aparte que demuestra que, sin sustituirla, todo aborta).
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- módulo JavaScript sin tipos
import { URL_ADMIN, listarMigraciones, urlParaBd } from '../../scripts/db/preparar-bd.mjs';

const PLANTILLA = 'gsb_m07_plantilla';
const ADMIN = '00000000-0000-4000-8000-00000000a001';
const leer = (r: string) => readFileSync(r, 'utf8');
const ORIGINALES = {
  aplicar: leer('supabase/manual/07-p34-y-retirada.sql'),
  estado: leer('supabase/manual/08-estado-migracion-07.sql'),
  revertir: leer('supabase/manual/09-reversion-07.sql'),
};
const local = (s: string) => s.replaceAll("current_database() = 'postgres'", 'true');
const SQL = {
  aplicar: local(ORIGINALES.aplicar),
  estado: local(ORIGINALES.estado),
  revertir: local(ORIGINALES.revertir),
};

type Fila = Record<string, unknown>;
const creadas: string[] = [];
let contador = 0;

async function conAdmin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: URL_ADMIN });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function conBd<T>(bd: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: urlParaBd(bd) });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end().catch(() => undefined);
  }
}

/** Ejecuta un script de varias sentencias; devuelve las filas de la ÚLTIMA sentencia. */
async function ejecutar(bd: string, sql: string): Promise<Fila[]> {
  return conBd(bd, async (c) => {
    const r = (await c.query(sql)) as unknown as pg.QueryResult | pg.QueryResult[];
    const ultima = Array.isArray(r) ? r[r.length - 1]! : r;
    return ultima.rows as Fila[];
  });
}

async function consultar(bd: string, sql: string, params: unknown[] = []): Promise<Fila[]> {
  return conBd(bd, async (c) => (await c.query(sql, params)).rows as Fila[]);
}

async function estado(bd: string): Promise<Record<number, string>> {
  const filas = await ejecutar(bd, SQL.estado);
  return Object.fromEntries(filas.map((f) => [Number(f.orden), String(f.resultado)]));
}

async function copia(): Promise<string> {
  contador += 1;
  const bd = `gsb_m07_${process.pid}_${contador}`;
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${bd} with (force)`);
    await c.query(`create database ${bd} template ${PLANTILLA}`);
  });
  creadas.push(bd);
  return bd;
}

async function fotos(bd: string) {
  return consultar(
    bd,
    `select i.titulo, f.estado_moderacion, f.motivo_rechazo from gsb.fotos f
     join gsb.incidencias i on i.id = f.incidencia_id order by i.titulo`,
  );
}

async function auditoria(bd: string) {
  return consultar(bd, `select id, accion, md5(a::text) as h from gsb.auditoria a order by id`);
}

const existe = async (bd: string, firma: string) =>
  (await consultar(bd, `select to_regprocedure($1) is not null as e`, [firma]))[0]!.e as boolean;

beforeAll(async () => {
  await conAdmin(async (c) => {
    await c.query(`drop database if exists ${PLANTILLA} with (force)`);
    await c.query(`create database ${PLANTILLA}`);
  });
  await conBd(PLANTILLA, async (c) => {
    const archivos = [
      'supabase/pruebas/entorno-supabase.sql',
      ...(await listarMigraciones()).filter((f: string) => !f.includes('20261205100000')),
    ];
    for (const a of archivos) await c.query(leer(a));

    await c.query(`
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'gsb_prueba_hereda_auth') then
          create role gsb_prueba_hereda_auth nologin inherit;
        end if;
      end $$;
      grant authenticated to gsb_prueba_hereda_auth;
      insert into auth.users (id, email) values ('${ADMIN}', 'admin.prueba@ejemplo.invalid');
      insert into gsb.miembros_equipo (usuario_id, rol) values ('${ADMIN}', 'administrador');
      insert into auth.mfa_factors values
        ('00000000-0000-4000-8000-0000000000f1', '${ADMIN}', 'verified', 'totp');`);

    const registrar = async (titulo: string) => {
      await c.query('set role service_role');
      const r = await c.query(
        `select * from gsb.registrar_incidencia(p_titulo => $1, p_descripcion => 'PRUEBA: SQL manual 07',
           p_lat => 40.672, p_lng => -4.089, p_categorias => '{aceras-pavimentos}',
           p_perfiles => '{movilidad_reducida}', p_foto_no_aportada => false,
           p_contacto_nombre => null, p_contacto_email => null, p_consentimiento => false)`,
        [titulo],
      );
      await c.query('reset role');
      return r.rows[0].incidencia_id as string;
    };
    const foto = async (inc: string, ruta: string) => {
      await c.query('set role service_role');
      const r = await c.query(`select gsb.registrar_foto($1, $2, 'antes') as id`, [inc, ruta]);
      await c.query('reset role');
      return r.rows[0].id as string;
    };
    const comoAdmin = async (sql: string, params: unknown[]) => {
      await c.query(`set role authenticated`);
      await c.query(`select set_config('request.jwt.claims', $1, false)`, [
        JSON.stringify({ sub: ADMIN, role: 'authenticated', aal: 'aal2' }),
      ]);
      await c.query(sql, params);
      await c.query('reset role');
      await c.query(`select set_config('request.jwt.claims', '', false)`);
    };

    const uno = await registrar('PRUEBA 1 rechazada');
    const dos = await registrar('PRUEBA 2 rechazada');
    const tres = await registrar('PRUEBA 3 pendiente');
    const cuatro = await registrar('PRUEBA 4 publicada');
    await foto(uno, 'prueba/m07/uno.jpg');
    await foto(dos, 'prueba/m07/dos.jpg');
    await foto(tres, 'prueba/m07/tres.jpg');
    const f4 = await foto(cuatro, 'prueba/m07/cuatro.jpg');
    await c.query('set role service_role');
    await c.query(`select gsb.marcar_foto_procesada($1, 'prueba/m07/cuatro.jpg')`, [f4]);
    await c.query('reset role');
    await comoAdmin(`select api.moderar_foto($1, 'aprobada', 'Foto de prueba de un bordillo')`, [
      f4,
    ]);
    await comoAdmin(`select api.cambiar_estado($1, 'publicada', 'PRUEBA publicada')`, [cuatro]);
    await c.query(`insert into storage.objects (bucket_id, name) values
      ('fotos-publicas', 'prueba/m07/cuatro.jpg')`);
    // Huella y estado «rechazada» de las incidencias técnicas, como en producción.
    await c.query(`set session_replication_role = replica;
      update gsb.incidencias set estado = 'rechazada', cerrada_en = now(),
             creada_en = '2026-12-03 13:41:11.86226+00' where id = '${uno}';
      update gsb.incidencias set estado = 'rechazada', cerrada_en = now() where id = '${dos}';
      set session_replication_role = origin;`);
    const codigos = await c.query(`select codigo_publico from gsb.incidencias order by 1`);
    expect(codigos.rows.map((r) => r.codigo_publico)).toEqual([
      'GSB-2026-000001',
      'GSB-2026-000002',
      'GSB-2026-000003',
      'GSB-2026-000004',
    ]);
  });
}, 120_000);

afterAll(async () => {
  await conAdmin(async (c) => {
    for (const bd of [...creadas, PLANTILLA]) {
      await c.query(`drop database if exists ${bd} with (force)`);
    }
  });
});

describe('SQL manual 07/08/09 (GSB-078)', () => {
  it('ejecución correcta: NO APLICADA → 07 (todo OK) → APLICADA, sin tocar datos ajenos', async () => {
    const bd = await copia();
    const antes = await estado(bd);
    expect(antes[99]).toBe('NO APLICADA');
    expect(antes[10]).toBe('PENDIENTE');
    expect(antes[7]).toBe('OK (estado previo)');
    const auditoriaAntes = await auditoria(bd);

    const resultado = await ejecutar(bd, SQL.aplicar);
    expect(resultado.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(resultado.at(-1)?.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect(resultado).toHaveLength(20);

    const despues = await estado(bd);
    expect(despues[99]).toBe('APLICADA');
    expect(despues[6]).toBe('OK');
    expect(despues[7]).toBe('OK (aplicadas)');
    expect(despues[11]).toBe('1 / 0');
    expect(await fotos(bd)).toEqual([
      expect.objectContaining({ titulo: 'PRUEBA 1 rechazada', estado_moderacion: 'rechazada' }),
      expect.objectContaining({ titulo: 'PRUEBA 2 rechazada', estado_moderacion: 'rechazada' }),
      expect.objectContaining({ titulo: 'PRUEBA 3 pendiente', estado_moderacion: 'pendiente' }),
      expect.objectContaining({ titulo: 'PRUEBA 4 publicada', estado_moderacion: 'aprobada' }),
    ]);
    const auditoriaDespues = await auditoria(bd);
    expect(auditoriaDespues.slice(0, auditoriaAntes.length)).toEqual(auditoriaAntes);
    expect(auditoriaDespues.slice(auditoriaAntes.length).map((f) => f.accion)).toEqual([
      'regularizar_foto_p34',
      'regularizar_foto_p34',
      'aplicar_sql_07',
    ]);
  });

  it('reejecución segura: 07 dos veces no cambia nada más y deja dos marcas', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    const fotosUna = await fotos(bd);
    const r = await ejecutar(bd, SQL.aplicar);
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(r[0]?.comprobacion).toBe('Estado previo: APLICADA');
    expect(await fotos(bd)).toEqual(fotosUna);
    expect((await estado(bd))[11]).toBe('2 / 0');
  });

  it('misma sesión (conexión reutilizada): 07, 07 y 09 seguidos funcionan', async () => {
    const bd = await copia();
    await conBd(bd, async (c) => {
      for (const sql of [SQL.aplicar, SQL.aplicar, SQL.revertir]) {
        const r = (await c.query(sql)) as unknown as pg.QueryResult[];
        expect(r.at(-1)!.rows.filter((f) => f.resultado !== 'OK')).toEqual([]);
      }
    });
    expect((await estado(bd))[99]).toBe('NO APLICADA (revertida)');
  });

  it('huella de producción incorrecta: 07 y 09 abortan y 08 dice BASE INCORRECTA', async () => {
    const bd = await copia();
    await consultar(
      bd,
      `set session_replication_role = replica;
       update gsb.incidencias set creada_en = creada_en + interval '1 second'
       where codigo_publico = 'GSB-2026-000001'`,
    );
    await expect(ejecutar(bd, SQL.aplicar)).rejects.toThrow(/ABORTADO: la huella de datos/);
    await expect(ejecutar(bd, SQL.revertir)).rejects.toThrow(/ABORTADO: la huella de datos/);
    expect((await estado(bd))[99]).toBe('BASE INCORRECTA');
    expect(await existe(bd, 'api.retirar_publicacion(uuid,text)')).toBe(false);
  });

  it('los archivos SIN adaptar abortan fuera de la base «postgres» de Supabase', async () => {
    const bd = await copia();
    await expect(ejecutar(bd, ORIGINALES.aplicar)).rejects.toThrow(/ABORTADO: la huella/);
    const filas = await ejecutar(bd, ORIGINALES.estado);
    expect(filas.at(-1)?.resultado).toBe('BASE INCORRECTA');
  });

  it('fallo antes del COMMIT (permiso por defecto inesperado): ROLLBACK completo', async () => {
    const bd = await copia();
    await consultar(
      bd,
      `do $$ begin
         if not exists (select 1 from pg_roles where rolname = 'gsb_prueba_colado') then
           create role gsb_prueba_colado nologin;
         end if;
       end $$;
       alter default privileges for role postgres in schema api
         grant execute on functions to gsb_prueba_colado;`,
    );
    const fotosAntes = await fotos(bd);
    const auditoriaAntes = await auditoria(bd);
    await expect(ejecutar(bd, SQL.aplicar)).rejects.toThrow(
      /ABORTADO \(ROLLBACK completo\)\. Verificaciones fallidas: .*retirar_publicacion.*gsb_prueba_colado/,
    );
    expect((await estado(bd))[99]).toBe('NO APLICADA');
    expect(await fotos(bd)).toEqual(fotosAntes);
    expect(await auditoria(bd)).toEqual(auditoriaAntes);
    expect(await existe(bd, 'gsb.cerrar_fotos_incidencia()')).toBe(false);
  });

  it('conexión cortada antes del COMMIT: el servidor lo deshace todo', async () => {
    const bd = await copia();
    const corte = SQL.aplicar.indexOf('\ncommit;\n');
    const c = new pg.Client({ connectionString: urlParaBd(bd) });
    c.on('error', () => undefined); // el corte es intencionado
    await c.connect();
    await c.query(SQL.aplicar.slice(0, corte));
    // Se pierde la conexión sin COMMIT (equivale a cerrar el navegador o a un corte de red).
    (
      c as unknown as { connection: { stream: { destroy: () => void } } }
    ).connection.stream.destroy();
    await new Promise((r) => setTimeout(r, 300));
    expect((await estado(bd))[99]).toBe('NO APLICADA');
    expect((await auditoria(bd)).some((f) => f.accion === 'aplicar_sql_07')).toBe(false);
  });

  it('respuesta perdida DESPUÉS del COMMIT: 08 lo detecta como APLICADA (recuperación)', async () => {
    const bd = await copia();
    const corte = SQL.aplicar.indexOf('\ncommit;\n') + '\ncommit;\n'.length;
    const c = new pg.Client({ connectionString: urlParaBd(bd) });
    c.on('error', () => undefined); // el corte es intencionado
    await c.connect();
    await c.query(SQL.aplicar.slice(0, corte));
    // No se llega a leer la tabla final: la persona no ve el resultado.
    (
      c as unknown as { connection: { stream: { destroy: () => void } } }
    ).connection.stream.destroy();
    const e = await estado(bd);
    expect(e[99]).toBe('APLICADA');
    expect(e[11]).toBe('1 / 0');
  });

  it('permisos inesperados, también heredados: 08 dice INESPERADO y 07 no toca nada', async () => {
    const bd = await copia();
    await consultar(
      bd,
      `do $$ begin
         if not exists (select 1 from pg_roles where rolname = 'gsb_prueba_colado') then
           create role gsb_prueba_colado nologin;
         end if;
         if not exists (select 1 from pg_roles where rolname = 'gsb_prueba_heredero') then
           create role gsb_prueba_heredero nologin inherit;
         end if;
       end $$;
       grant gsb_prueba_colado to gsb_prueba_heredero;
       grant execute on function gsb.validar_cambio_incidencia() to gsb_prueba_colado;`,
    );
    const e = await estado(bd);
    expect(e[99]).toBe('INESPERADO');
    expect(e[6]).toMatch(/gsb_prueba_colado/);
    expect(e[6]).toMatch(/gsb_prueba_heredero/);
    expect(e[6]).not.toMatch(/gsb_prueba_hereda_auth/);
    await expect(ejecutar(bd, SQL.aplicar)).rejects.toThrow(/el estado previo es INESPERADO/);
    expect(await existe(bd, 'gsb.cerrar_fotos_incidencia()')).toBe(false);
  });

  it('PUBLIC con EXECUTE sobre una función: se detecta', async () => {
    const bd = await copia();
    await consultar(bd, `grant execute on function gsb.validar_cambio_incidencia() to public`);
    const e = await estado(bd);
    expect(e[99]).toBe('INESPERADO');
    expect(e[6]).toMatch(/ACL PUBLIC/);
  });

  it('política previa con el mismo nombre y predicado incorrecto: INESPERADO y 07 aborta', async () => {
    const bd = await copia();
    await consultar(
      bd,
      `create policy gsb_publicas_retirables_borrado on storage.objects for delete to authenticated
         using (bucket_id = 'fotos-publicas')`,
    );
    expect((await estado(bd))[99]).toBe('INESPERADO');
    await expect(ejecutar(bd, SQL.aplicar)).rejects.toThrow(/el estado previo es INESPERADO/);
  });

  it('política adicional amplia tras aplicar: 08 la detecta (predicados, no solo nombres)', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    await consultar(
      bd,
      `create policy borrado_libre on storage.objects for delete to authenticated using (true)`,
    );
    const e = await estado(bd);
    expect(e[7]).toBe('FALLO');
    expect(e[99]).toBe('INESPERADO');
    await expect(ejecutar(bd, SQL.aplicar)).rejects.toThrow(/el estado previo es INESPERADO/);
  });

  it('predicado alterado en una política existente con el nombre correcto: se detecta', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    await consultar(
      bd,
      `alter policy gsb_publicas_retirables_borrado on storage.objects
         using (bucket_id = 'fotos-publicas' and gsb.es_moderador())`,
    );
    expect((await estado(bd))[7]).toBe('FALLO');
  });

  it('función alterada tras aplicar (mismo nombre, otro cuerpo): se detecta por MD5', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    await consultar(
      bd,
      `create or replace function gsb.foto_publica_retirable(p_nombre text) returns boolean
       language sql stable security definer set search_path = '' as $$ select true $$`,
    );
    const e = await estado(bd);
    expect(e[4]).toBe('FALLO');
    expect(e[99]).toBe('INESPERADO');
  });

  it('recuperación: 09 revierte sin tocar datos ni auditoría y 07 se puede volver a aplicar', async () => {
    const bd = await copia();
    await expect(ejecutar(bd, SQL.revertir)).rejects.toThrow(
      /solo se revierte desde el estado APLICADA/,
    );
    await ejecutar(bd, SQL.aplicar);
    const fotosAplicada = await fotos(bd);
    const auditoriaAplicada = await auditoria(bd);

    const r = await ejecutar(bd, SQL.revertir);
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(r.at(-1)?.comprobacion).toBe('REVERSIÓN COMPLETADA');
    const e = await estado(bd);
    expect(e[99]).toBe('NO APLICADA (revertida)');
    expect(e[4]).toBe('AUSENTE (función original)');
    expect(await fotos(bd)).toEqual(fotosAplicada);
    const auditoriaRevertida = await auditoria(bd);
    expect(auditoriaRevertida.slice(0, auditoriaAplicada.length)).toEqual(auditoriaAplicada);
    expect(auditoriaRevertida.slice(auditoriaAplicada.length).map((f) => f.accion)).toEqual([
      'revertir_sql_07',
    ]);
    // La retirada vuelve a estar prohibida por la función original.
    expect(await existe(bd, 'api.retirar_publicacion(uuid,text)')).toBe(false);

    const otra = await ejecutar(bd, SQL.aplicar);
    expect(otra.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect((await estado(bd))[99]).toBe('APLICADA');
  });

  it('08 es una única sentencia SELECT (solo lectura) y funciona en una transacción READ ONLY', async () => {
    const bd = await copia();
    const cuerpo = ORIGINALES.estado.replace(/^--.*$/gm, '').trim();
    // Un único punto y coma al final de línea: el que cierra la sentencia.
    expect(cuerpo.match(/;\s*$/gm)).toHaveLength(1);
    expect(cuerpo.endsWith(';')).toBe(true);
    expect(cuerpo).toMatch(/^with\b/);
    const filas = await ejecutar(
      bd,
      `begin transaction read only; ${SQL.estado.replace(/;\s*$/, '')}; `,
    );
    expect(filas.at(-1)?.resultado).toBe('NO APLICADA');
    await consultar(bd, 'select 1');
  });
});

/**
 * GSB-088/089 · Finales de línea. En producción, el cuerpo de gsb.validar_cambio_incidencia() está
 * guardado con CRLF (2.920 bytes frente a 2.851; 69 saltos de línea), sin ninguna otra diferencia.
 * La huella normaliza SOLO CRLF → LF; cualquier otro cambio debe seguir dando INESPERADO.
 */
describe('SQL manual 07/08/09 · finales de línea CRLF (GSB-089)', () => {
  const ORIGINAL = leer('supabase/migrations/20261203100100_incidencias.sql');
  const CAB = 'create or replace function gsb.validar_cambio_incidencia()';
  const i = ORIGINAL.indexOf(CAB);
  const VALIDAR_LF = ORIGINAL.slice(i, ORIGINAL.indexOf('$$;', ORIGINAL.indexOf('$$', i) + 2) + 3);
  const crlf = (t: string) => t.replace(/\r?\n/g, '\r\n');
  const cuerpoGuardado = async (bd: string) =>
    (
      await consultar(
        bd,
        `select prosrc, octet_length(prosrc) as bytes from pg_proc
         where oid = 'gsb.validar_cambio_incidencia()'::regprocedure`,
      )
    )[0]!;

  it('reproduce producción: la función original guardada con CRLF da NO APLICADA, no INESPERADO', async () => {
    const bd = await copia();
    const lf = await cuerpoGuardado(bd);
    await consultar(bd, crlf(VALIDAR_LF));
    const guardado = await cuerpoGuardado(bd);
    const saltos = (String(lf.prosrc).match(/\n/g) ?? []).length;
    // Mismo cuerpo, solo con un CR más por salto de línea (como en producción: +69 bytes).
    expect(String(guardado.prosrc)).toContain('\r\n');
    expect(Number(guardado.bytes) - Number(lf.bytes)).toBe(saltos);
    expect(String(guardado.prosrc).replaceAll('\r\n', '\n')).toBe(lf.prosrc);

    const e = await estado(bd);
    expect(e[99]).toBe('NO APLICADA');
    expect(Object.values(e)).not.toContain('FALLO');
  });

  it('con la función CRLF, 07 aplica (todo OK), 08 dice APLICADA y 09 revierte', async () => {
    const bd = await copia();
    await consultar(bd, crlf(VALIDAR_LF));
    const r = await ejecutar(bd, SQL.aplicar);
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect(r.at(-1)?.comprobacion).toBe('INTERVENCIÓN COMPLETADA');
    expect((await estado(bd))[99]).toBe('APLICADA');
    const v = await ejecutar(bd, SQL.revertir);
    expect(v.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect((await estado(bd))[99]).toBe('NO APLICADA (revertida)');
  });

  it('archivos 07, 08 y 09 enviados con CRLF (como desde el SQL Editor): mismo resultado', async () => {
    const bd = await copia();
    await consultar(bd, crlf(VALIDAR_LF));
    expect((await ejecutar(bd, crlf(SQL.estado))).at(-1)?.resultado).toBe('NO APLICADA');
    const r = await ejecutar(bd, crlf(SQL.aplicar));
    expect(r.filter((f) => f.resultado !== 'OK')).toEqual([]);
    // Las funciones nuevas quedan guardadas con CRLF y 08 las reconoce.
    const nueva = await consultar(
      bd,
      `select position(chr(13) in prosrc) > 0 as cr from pg_proc
       where oid = 'api.retirar_publicacion(uuid,text)'::regprocedure`,
    );
    expect(nueva[0]!.cr).toBe(true);
    expect((await ejecutar(bd, crlf(SQL.estado))).at(-1)?.resultado).toBe('APLICADA');
    const v = await ejecutar(bd, crlf(SQL.revertir));
    expect(v.filter((f) => f.resultado !== 'OK')).toEqual([]);
    expect((await estado(bd))[99]).toBe('NO APLICADA (revertida)');
  });

  it('CRLF + cambio funcional real (quitar un «not»): INESPERADO y 07 aborta sin tocar nada', async () => {
    const bd = await copia();
    const alterada = VALIDAR_LF.replace(
      'if not new.foto_no_aportada and not exists',
      'if new.foto_no_aportada and not exists',
    );
    expect(alterada).not.toBe(VALIDAR_LF);
    await consultar(bd, crlf(alterada));
    const fotosAntes = await fotos(bd);
    const auditoriaAntes = await auditoria(bd);
    const e = await estado(bd);
    expect(e[4]).toBe('FALLO');
    expect(e[99]).toBe('INESPERADO');
    await expect(ejecutar(bd, SQL.aplicar)).rejects.toThrow(/ABORTADO/);
    expect(await fotos(bd)).toEqual(fotosAntes);
    expect(await auditoria(bd)).toEqual(auditoriaAntes);
    expect(await existe(bd, 'api.retirar_publicacion(uuid,text)')).toBe(false);
  });

  it('solo se normaliza CRLF: un CR suelto o un espacio añadido siguen dando INESPERADO', async () => {
    for (const variante of [
      VALIDAR_LF.replace('\nbegin\n', '\rbegin\n'), // CR sin LF
      VALIDAR_LF.replace('\nbegin\n', '\nbegin \n'), // espacio al final de una línea
      crlf(VALIDAR_LF).replace('\r\nbegin\r\n', '\r\n\r\nbegin\r\n'), // línea en blanco añadida
    ]) {
      expect(variante).not.toBe(VALIDAR_LF);
      const bd = await copia();
      await consultar(bd, variante);
      const e = await estado(bd);
      expect(e[4]).toBe('FALLO');
      expect(e[99]).toBe('INESPERADO');
    }
  });

  it('tras aplicar, una función nueva alterada y guardada con CRLF sigue detectándose', async () => {
    const bd = await copia();
    await ejecutar(bd, SQL.aplicar);
    await consultar(
      bd,
      crlf(`create or replace function gsb.foto_publica_retirable(p_nombre text) returns boolean
       language sql stable security definer set search_path = '' as $$
 select true
$$`),
    );
    const e = await estado(bd);
    expect(e[4]).toBe('FALLO');
    expect(e[99]).toBe('INESPERADO');
  });
});
