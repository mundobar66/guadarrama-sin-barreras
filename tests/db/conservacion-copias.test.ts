/**
 * GSB-124 · Conservación (P-44, P-45) y credencial de copias (P-41)
 * (migración 20261207100000_conservacion_y_copias.sql).
 * Datos sintéticos «PRUEBA»; cada prueba se deshace al terminar.
 */
import { describe, expect, it } from 'vitest';
import {
  ANON,
  PERMISO_DENEGADO,
  SERVICIO,
  admin,
  como,
  crearMiembro,
  enTransaccion,
  moderador,
  registrarIncidencia,
  type Cliente,
} from './utilidades';

const PURGA = `select gsb.purgar_datos_caducados() as r`;
type Res = { r: Record<string, unknown> };

async function aprobar(c: Cliente, clave: string, aprobado = true) {
  await admin(c, `update gsb.configuracion set aprobado_por_vxg = $2 where clave = $1`, [
    clave,
    aprobado,
  ]);
}

/** Incidencia rechazada hace `dias` días, con una foto pendiente que el cierre rechaza. */
async function rechazadaConFoto(c: Cliente, mod: string, dias: number) {
  const inc = await registrarIncidencia(c, { contacto: true });
  const foto = await como<{ id: string }>(
    c,
    SERVICIO,
    `select gsb.registrar_foto($1, $2, 'antes') as id`,
    [inc.incidencia_id, `prueba/${inc.incidencia_id}/rechazada.jpg`],
  );
  const fotoId = foto.filas[0]!.id;
  const r = await como(c, moderador(mod), `select api.cambiar_estado($1, 'rechazada', $2)`, [
    inc.incidencia_id,
    'PRUEBA: no procede',
  ]);
  if (r.error) throw r.error;
  await admin(
    c,
    `update gsb.incidencias set cerrada_en = now() - make_interval(days => $2) where id = $1`,
    [inc.incidencia_id, dias],
  );
  await admin(
    c,
    `update gsb.fotos set moderada_en = now() - make_interval(days => $2) where id = $1`,
    [fotoId, dias],
  );
  return { inc: inc.incidencia_id, fotoId };
}

describe('purga sin aprobación de VXG (estado real)', () => {
  it('los plazos nuevos se crean SIN aprobar y la purga no borra nada', async () => {
    await enTransaccion(async (c) => {
      const plazos = await admin<{ clave: string; aprobado_por_vxg: boolean }>(
        c,
        `select clave, aprobado_por_vxg from gsb.configuracion
         where clave in ('conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias')
         order by clave`,
      );
      expect(plazos).toEqual([
        { clave: 'conservacion_auditoria_dias', aprobado_por_vxg: false },
        { clave: 'conservacion_incidencias_no_publicadas_dias', aprobado_por_vxg: false },
      ]);
      for (const clave of ['conservacion_fotos_rechazadas_dias', 'conservacion_contactos_dias'])
        await aprobar(c, clave, false);
      const mod = await crearMiembro(c, 'moderador');
      const { inc, fotoId } = await rechazadaConFoto(c, mod, 2000);
      await admin(
        c,
        `insert into gsb.auditoria (accion, entidad, creado_en) values ('prueba', 'prueba', now() - interval '5000 days')`,
      );
      const [res] = await admin<Res>(c, PURGA);
      expect(res!.r).toMatchObject({
        contactos: 'plazo pendiente de aprobación',
        fotos_rechazadas: 'plazo pendiente de aprobación',
        incidencias_no_publicadas: 'plazo pendiente de aprobación',
        auditoria: 'plazo pendiente de aprobación',
      });
      expect(await admin(c, `select 1 from gsb.incidencias where id = $1`, [inc])).toHaveLength(1);
      expect(await admin(c, `select 1 from gsb.fotos where id = $1`, [fotoId])).toHaveLength(1);
      expect(await admin(c, `select 1 from gsb.auditoria where accion = 'prueba'`)).toHaveLength(1);
      expect(
        (await como(c, SERVICIO, `select * from api.servidor_fotos_para_borrar()`)).filas,
      ).toEqual([]);
    });
  });
});

describe('P-44 · fotos rechazadas: primero el archivo, después la fila', () => {
  it('la purga SQL ya no borra la fila (dejaría el archivo huérfano); solo la cuenta', async () => {
    await enTransaccion(async (c) => {
      await aprobar(c, 'conservacion_fotos_rechazadas_dias');
      const mod = await crearMiembro(c, 'moderador');
      const { fotoId } = await rechazadaConFoto(c, mod, 40);
      const [res] = await admin<Res>(c, PURGA);
      expect(res!.r.fotos_rechazadas_pendientes_de_archivo).toBe(1);
      expect(await admin(c, `select 1 from gsb.fotos where id = $1`, [fotoId])).toHaveLength(1);
    });
  });

  it('el servidor lista las caducadas y confirma el borrado; queda auditado', async () => {
    await enTransaccion(async (c) => {
      await aprobar(c, 'conservacion_fotos_rechazadas_dias');
      const mod = await crearMiembro(c, 'moderador');
      const vieja = await rechazadaConFoto(c, mod, 40);
      const reciente = await rechazadaConFoto(c, mod, 5);
      const lista = await como<{ foto_id: string; ruta_cuarentena: string }>(
        c,
        SERVICIO,
        `select * from api.servidor_fotos_para_borrar()`,
      );
      expect(lista.filas.map((f) => f.foto_id)).toEqual([vieja.fotoId]);
      expect(lista.filas[0]!.ruta_cuarentena).toBe(`prueba/${vieja.inc}/rechazada.jpg`);

      const noCaducada = await como<{ ok: boolean }>(
        c,
        SERVICIO,
        `select api.servidor_confirmar_borrado_foto($1) as ok`,
        [reciente.fotoId],
      );
      expect(noCaducada.filas[0]!.ok).toBe(false);
      const ok = await como<{ ok: boolean }>(
        c,
        SERVICIO,
        `select api.servidor_confirmar_borrado_foto($1) as ok`,
        [vieja.fotoId],
      );
      expect(ok.filas[0]!.ok).toBe(true);
      expect(await admin(c, `select 1 from gsb.fotos where id = $1`, [vieja.fotoId])).toHaveLength(
        0,
      );
      expect(
        await admin(c, `select 1 from gsb.fotos where id = $1`, [reciente.fotoId]),
      ).toHaveLength(1);
      expect(
        await admin(
          c,
          `select accion from gsb.auditoria where entidad = 'foto' and entidad_id = $1`,
          [vieja.fotoId],
        ),
      ).toEqual([{ accion: 'purga_foto' }]);
    });
  });

  it('solo el servidor puede listar o confirmar borrados', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, moderador(adm)]) {
        for (const sql of [
          `select * from api.servidor_fotos_para_borrar()`,
          `select api.servidor_confirmar_borrado_foto(gen_random_uuid())`,
          `select * from gsb.fotos_rechazadas_caducadas()`,
        ]) {
          expect((await como(c, quien, sql)).error?.message).toMatch(PERMISO_DENEGADO);
        }
      }
    });
  });
});

describe('P-45 · incidencias no publicadas y auditoría', () => {
  it('borra la incidencia caducada con su historial y contacto, solo cuando ya no tiene fotos', async () => {
    await enTransaccion(async (c) => {
      await aprobar(c, 'conservacion_incidencias_no_publicadas_dias');
      await aprobar(c, 'conservacion_fotos_rechazadas_dias');
      const mod = await crearMiembro(c, 'moderador');
      const vieja = await rechazadaConFoto(c, mod, 400);
      const reciente = await rechazadaConFoto(c, mod, 100);

      // Con la foto todavía en la base de datos (su archivo no se ha borrado), no se toca.
      let [res] = await admin<Res>(c, PURGA);
      expect(res!.r.incidencias_no_publicadas).toBe(0);
      expect(
        await admin(c, `select 1 from gsb.incidencias where id = $1`, [vieja.inc]),
      ).toHaveLength(1);

      await como(c, SERVICIO, `select api.servidor_confirmar_borrado_foto($1)`, [vieja.fotoId]);
      [res] = await admin<Res>(c, PURGA);
      expect(res!.r.incidencias_no_publicadas).toBe(1);
      for (const tabla of [
        'incidencias',
        'historial_estados',
        'contactos',
        'incidencia_categorias',
      ]) {
        const col = tabla === 'incidencias' ? 'id' : 'incidencia_id';
        expect(
          await admin(c, `select 1 from gsb.${tabla} where ${col} = $1`, [vieja.inc]),
        ).toHaveLength(0);
      }
      expect(
        await admin(c, `select 1 from gsb.incidencias where id = $1`, [reciente.inc]),
      ).toHaveLength(1);
      const [integro] = await admin<{ ok: boolean }>(c, `select gsb.historial_integro($1) as ok`, [
        reciente.inc,
      ]);
      expect(integro!.ok).toBe(true);
      expect(
        await admin(
          c,
          `select accion from gsb.auditoria where entidad = 'incidencia' and entidad_id = $1 and accion = 'purga_incidencia'`,
          [vieja.inc],
        ),
      ).toHaveLength(1);
    });
  });

  it('borra la duplicada caducada y conserva la original, que sigue abierta', async () => {
    await enTransaccion(async (c) => {
      await aprobar(c, 'conservacion_incidencias_no_publicadas_dias');
      const mod = await crearMiembro(c, 'moderador');
      const original = await registrarIncidencia(c);
      const copia = await registrarIncidencia(c);
      const d = await como(
        c,
        moderador(mod),
        `select api.cambiar_estado($1, 'duplicada', 'PRUEBA', $2)`,
        [copia.incidencia_id, original.incidencia_id],
      );
      if (d.error) throw d.error;
      await admin(
        c,
        `update gsb.incidencias set cerrada_en = now() - interval '400 days' where id = $1`,
        [copia.incidencia_id],
      );
      const [res] = await admin<Res>(c, PURGA);
      expect(res!.r.incidencias_no_publicadas).toBe(1);
      expect(
        await admin(c, `select 1 from gsb.incidencias where id = $1`, [copia.incidencia_id]),
      ).toHaveLength(0);
      expect(
        await admin(c, `select 1 from gsb.incidencias where id = $1`, [original.incidencia_id]),
      ).toHaveLength(1);
    });
  });

  it('nunca borra incidencias publicadas', async () => {
    await enTransaccion(async (c) => {
      await aprobar(c, 'conservacion_incidencias_no_publicadas_dias');
      const inc = await registrarIncidencia(c);
      await admin(
        c,
        `update gsb.incidencias set cerrada_en = now() - interval '4000 days' where id = $1`,
        [inc.incidencia_id],
      );
      const [res] = await admin<Res>(c, PURGA);
      expect(res!.r.incidencias_no_publicadas).toBe(0);
      expect(
        await admin(c, `select 1 from gsb.incidencias where id = $1`, [inc.incidencia_id]),
      ).toHaveLength(1);
    });
  });

  it('borra la auditoría caducada solo con el plazo aprobado', async () => {
    await enTransaccion(async (c) => {
      await aprobar(c, 'conservacion_auditoria_dias');
      await admin(
        c,
        `insert into gsb.auditoria (accion, entidad, creado_en) values
        ('prueba_vieja', 'prueba', now() - interval '1200 days'),
        ('prueba_nueva', 'prueba', now() - interval '10 days')`,
      );
      const [res] = await admin<Res>(c, PURGA);
      expect(res!.r.auditoria).toBeGreaterThanOrEqual(1);
      expect(await admin(c, `select accion from gsb.auditoria where entidad = 'prueba'`)).toEqual([
        { accion: 'prueba_nueva' },
      ]);
    });
  });

  it('fuera de la purga, historial y auditoría siguen siendo de solo inserción', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      await admin(c, `insert into gsb.auditoria (accion, entidad) values ('prueba', 'prueba')`);
      const intento = async (sql: string, params: unknown[] = []) => {
        await c.query('savepoint s');
        try {
          await c.query(sql, params);
          await c.query('release savepoint s');
          return null;
        } catch (e) {
          await c.query('rollback to savepoint s');
          return (e as Error).message;
        }
      };
      expect(
        await intento(`delete from gsb.historial_estados where incidencia_id = $1`, [
          inc.incidencia_id,
        ]),
      ).toMatch(/solo inserción/);
      expect(await intento(`delete from gsb.auditoria`)).toMatch(/solo inserción/);
      // Ni siquiera con la marca de la purga se puede MODIFICAR o vaciar, ni tocar otras tablas.
      await c.query(`select set_config('gsb.purga_en_curso', 'si', true)`);
      expect(await intento(`update gsb.auditoria set accion = 'x'`)).toMatch(/solo inserción/);
      expect(await intento(`truncate gsb.auditoria`)).toMatch(/solo inserción/);
      expect(await intento(`delete from gsb.actuaciones`)).toBeNull(); // sin filas: no salta el disparador
      await admin(c, `select set_config('gsb.purga_en_curso', '', true)`);
    });
  });
});

describe('P-41 · credencial de copias gsb_copias', () => {
  it('lee TODAS las tablas de gsb con RLS activa, sin poder escribir ni ver cuentas', async () => {
    await enTransaccion(async (c) => {
      await registrarIncidencia(c, { contacto: true });
      const { n } = (
        await admin<{ n: number }>(c, `select count(*)::int as n from gsb.contactos`)
      )[0]!;
      expect(await admin(c, `select * from gsb.copias_tablas_sin_politica()`)).toEqual([]);

      await c.query('savepoint s');
      await c.query('set local role gsb_copias');
      await c.query('set local row_security = on');
      const leido = await c.query(`select count(*)::int as n from gsb.contactos`);
      expect(leido.rows[0].n).toBe(n);
      expect((await c.query(`select * from gsb.copias_tablas_sin_politica()`)).rows).toEqual([]);
      await c.query('release savepoint s');

      for (const sql of [
        `insert into gsb.auditoria (accion, entidad) values ('x', 'x')`,
        `delete from gsb.contactos`,
        `select * from auth.users`,
        `select * from api.servidor_fotos_para_borrar()`,
        `select gsb.activar_credencial_copias()`,
      ]) {
        await c.query('savepoint s');
        await c.query('set local role gsb_copias');
        await expect(c.query(sql), sql).rejects.toThrow(/permission denied/);
        await c.query('rollback to savepoint s');
      }
    });
  });

  it('no puede iniciar sesión hasta activarla, y es de solo lectura por defecto', async () => {
    await enTransaccion(async (c) => {
      const [rol] = await admin<{ rolcanlogin: boolean; rolsuper: boolean; rolbypassrls: boolean }>(
        c,
        `select rolcanlogin, rolsuper, rolbypassrls from pg_roles where rolname = 'gsb_copias'`,
      );
      expect(rol).toEqual({ rolcanlogin: false, rolsuper: false, rolbypassrls: false });
      const [ajuste] = await admin<{ c: string[] }>(
        c,
        `select setconfig as c from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
         where r.rolname = 'gsb_copias' and s.setdatabase = 0`,
      );
      expect(ajuste!.c).toContain('default_transaction_read_only=on');
    });
  });

  it('solo la administración técnica (propietaria) puede activar la credencial', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, moderador(adm), SERVICIO]) {
        const r = await como(c, quien, `select gsb.activar_credencial_copias()`);
        expect(r.error?.message).toMatch(/permission denied/);
      }
      const { clave } = (
        await admin<{ clave: string }>(c, `select gsb.activar_credencial_copias() as clave`)
      )[0]!;
      expect(clave).toMatch(/^[A-Za-z0-9]{40}$/);
      const [rol] = await admin<{ rolcanlogin: boolean }>(
        c,
        `select rolcanlogin from pg_roles where rolname = 'gsb_copias'`,
      );
      expect(rol!.rolcanlogin).toBe(true);
    });
  });
});
