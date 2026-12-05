/**
 * GSB-083 · P-37: fotos de una incidencia reabierta
 * (migración 20261205120000_reapertura_fotos.sql).
 * Datos sintéticos «PRUEBA»; cada prueba se deshace al terminar.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SERVICIO,
  admin,
  como,
  crearMiembro,
  enTransaccion,
  fotoAprobada,
  moderador,
  publicar,
  registrarIncidencia,
  type Cliente,
} from './utilidades';

const MIGRACION = readFileSync('supabase/migrations/20261205120000_reapertura_fotos.sql', 'utf8');

type Foto = {
  id: string;
  estado_moderacion: string;
  motivo_rechazo: string | null;
  moderada_por: string | null;
  moderada_en: string | null;
  ruta_cuarentena: string;
  ruta_publica: string | null;
  procesada_en: string | null;
};

async function fotoPendiente(c: Cliente, incidencia: string): Promise<string> {
  const r = await como<{ id: string }>(c, SERVICIO, `select gsb.registrar_foto($1, $2) as id`, [
    incidencia,
    `prueba/${incidencia}/${Math.random().toString(36).slice(2)}.jpg`,
  ]);
  if (r.error) throw r.error;
  return r.filas[0]!.id;
}

async function foto(c: Cliente, id: string): Promise<Foto> {
  const [f] = await admin<Foto>(
    c,
    `select id, estado_moderacion::text, motivo_rechazo, moderada_por, moderada_en::text,
            ruta_cuarentena, ruta_publica, procesada_en::text
     from gsb.fotos where id = $1`,
    [id],
  );
  return f!;
}

/** Simula el archivo subido a cuarentena (el cliente local de Storage es una tabla). */
async function enCuarentena(c: Cliente, id: string): Promise<void> {
  await admin(
    c,
    `insert into storage.objects (bucket_id, name)
     select 'fotos-cuarentena', ruta_cuarentena from gsb.fotos where id = $1`,
    [id],
  );
}

async function cambiarEstado(c: Cliente, mod: string, inc: string, estado: string, coment: string) {
  const r = await como(c, moderador(mod), `select api.cambiar_estado($1, $2, $3)`, [
    inc,
    estado,
    coment,
  ]);
  if (r.error) throw r.error;
}

const rechazar = (c: Cliente, mod: string, inc: string) =>
  cambiarEstado(c, mod, inc, 'rechazada', 'PRUEBA no es una barrera');
const reabrir = (c: Cliente, mod: string, inc: string) =>
  cambiarEstado(c, mod, inc, 'pendiente_revision', 'PRUEBA se revisa de nuevo');

async function auditoria(c: Cliente, accion: string, foto: string) {
  return admin<{ usuario_id: string | null; detalles: Record<string, unknown> }>(
    c,
    `select usuario_id, detalles from gsb.auditoria where accion = $1 and entidad_id = $2 order by id`,
    [accion, foto],
  );
}

describe('P-37: reapertura de una incidencia rechazada', () => {
  it('restaura solo las fotos rechazadas por el cierre; las rechazadas a mano siguen rechazadas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const pendiente = await fotoPendiente(c, inc.incidencia_id);
      const aprobada = await fotoAprobada(c, inc.incidencia_id, mod);
      const manual = await fotoPendiente(c, inc.incidencia_id);
      for (const f of [pendiente, aprobada, manual]) await enCuarentena(c, f);
      const m = await como(
        c,
        moderador(mod),
        `select api.moderar_foto($1, 'rechazada', null, 'PRUEBA foto borrosa')`,
        [manual],
      );
      expect(m.error).toBeNull();

      await rechazar(c, mod, inc.incidencia_id);
      for (const f of [pendiente, aprobada, manual]) {
        expect((await foto(c, f)).estado_moderacion).toBe('rechazada');
      }
      await reabrir(c, mod, inc.incidencia_id);

      for (const f of [pendiente, aprobada]) {
        expect(await foto(c, f)).toMatchObject({
          estado_moderacion: 'pendiente',
          motivo_rechazo: null,
          moderada_por: null,
          moderada_en: null,
          ruta_publica: null,
          procesada_en: null,
        });
        const [aud] = await auditoria(c, 'restaurar_foto_reapertura', f);
        expect(aud!.usuario_id).toBe(mod);
        expect(aud!.detalles).toMatchObject({
          incidencia: inc.incidencia_id,
          estado_incidencia_anterior: 'rechazada',
          motivo_rechazo: 'Incidencia rechazada: PRUEBA no es una barrera',
        });
      }
      expect(
        (await auditoria(c, 'restaurar_foto_reapertura', aprobada))[0]!.detalles,
      ).toMatchObject({ estado_previo: 'aprobada' });
      expect(await foto(c, manual)).toMatchObject({
        estado_moderacion: 'rechazada',
        motivo_rechazo: 'PRUEBA foto borrosa',
      });
      expect(await auditoria(c, 'restaurar_foto_reapertura', manual)).toHaveLength(0);
      expect(
        await admin(c, `select 1 from gsb.fotos_rechazo_cierre where incidencia_id = $1`, [
          inc.incidencia_id,
        ]),
      ).toHaveLength(0);
    });
  });

  it('una foto restaurada se puede aprobar de nuevo (flujo de aprobar-foto) y publicar', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const f = await fotoAprobada(c, inc.incidencia_id, mod);
      await enCuarentena(c, f);
      await rechazar(c, mod, inc.incidencia_id);
      await reabrir(c, mod, inc.incidencia_id);

      const p = await como<{ ruta_cuarentena: string }>(
        c,
        SERVICIO,
        `select * from api.servidor_foto_pendiente($1)`,
        [f],
      );
      const ruta = p.filas[0]!.ruta_cuarentena;
      expect(ruta).toBe((await foto(c, f)).ruta_cuarentena);
      const proc = await como(c, SERVICIO, `select api.servidor_marcar_foto_procesada($1, $2)`, [
        f,
        ruta,
      ]);
      expect(proc.error).toBeNull();
      const ap = await como(c, moderador(mod), `select api.moderar_foto($1, 'aprobada', $2)`, [
        f,
        'Fotografía de prueba: bordillo sin rebaje',
      ]);
      expect(ap.error).toBeNull();
      await cambiarEstado(c, mod, inc.incidencia_id, 'publicada', 'PRUEBA validada');
      expect(await foto(c, f)).toMatchObject({ estado_moderacion: 'aprobada', ruta_publica: ruta });
    });
  });

  it('sin archivo en cuarentena no se restaura y queda auditado', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const f = await fotoPendiente(c, inc.incidencia_id);
      await rechazar(c, mod, inc.incidencia_id);
      await reabrir(c, mod, inc.incidencia_id);
      expect((await foto(c, f)).estado_moderacion).toBe('rechazada');
      const [aud] = await auditoria(c, 'foto_no_restaurada_reapertura', f);
      expect(aud!.detalles).toMatchObject({ motivo: 'sin_archivo_en_cuarentena' });
      expect(
        await admin(c, `select 1 from gsb.fotos_rechazo_cierre where foto_id = $1`, [f]),
      ).toHaveLength(0);
    });
  });

  it('con la copia pública sin retirar no se restaura; tras retirarla, otra reapertura sí', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const f = await fotoAprobada(c, inc.incidencia_id, mod);
      await enCuarentena(c, f);
      const rutaPublica = (await foto(c, f)).ruta_publica!;
      await admin(
        c,
        `insert into storage.objects (bucket_id, name) values ('fotos-publicas', $1)`,
        [rutaPublica],
      );
      await rechazar(c, mod, inc.incidencia_id);
      await reabrir(c, mod, inc.incidencia_id);
      expect(await foto(c, f)).toMatchObject({
        estado_moderacion: 'rechazada',
        ruta_publica: rutaPublica,
      });
      expect((await auditoria(c, 'foto_no_restaurada_reapertura', f))[0]!.detalles).toMatchObject({
        motivo: 'copia_publica_sin_retirar',
      });

      // El equipo retira la copia (política de 20261205100000) y se vuelve a rechazar y reabrir.
      const borrado = await como(
        c,
        moderador(mod),
        `delete from storage.objects where bucket_id = 'fotos-publicas' and name = $1 returning name`,
        [rutaPublica],
      );
      expect(borrado.filas).toHaveLength(1);
      await rechazar(c, mod, inc.incidencia_id);
      await reabrir(c, mod, inc.incidencia_id);
      expect(await foto(c, f)).toMatchObject({
        estado_moderacion: 'pendiente',
        ruta_publica: null,
      });
    });
  });

  it('tras una retirada de publicación, la reapertura restaura la foto ya retirada', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      const [fila] = await admin<{ id: string }>(
        c,
        `select id from gsb.fotos where incidencia_id = $1`,
        [inc.incidencia_id],
      );
      const id = fila!.id;
      await enCuarentena(c, id);
      const r = await como(c, moderador(adm), `select * from api.retirar_publicacion($1, $2)`, [
        inc.incidencia_id,
        'PRUEBA: publicada por error en una prueba',
      ]);
      expect(r.error).toBeNull();
      await reabrir(c, adm, inc.incidencia_id);
      expect((await foto(c, id)).estado_moderacion).toBe('pendiente');
    });
  });

  it('no restaura los rechazos manuales previos al cambio de estado ni las fotos remoderadas después', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      // Como hace el panel: rechaza a mano las pendientes con el mismo texto que el cierre.
      const panel = await fotoPendiente(c, inc.incidencia_id);
      const remoderada = await fotoAprobada(c, inc.incidencia_id, mod);
      for (const f of [panel, remoderada]) await enCuarentena(c, f);
      expect(
        (
          await como(c, moderador(mod), `select api.moderar_foto($1, 'rechazada', null, $2)`, [
            panel,
            'Incidencia rechazada: PRUEBA no es una barrera',
          ])
        ).error,
      ).toBeNull();
      await rechazar(c, mod, inc.incidencia_id);
      // Después del cierre, la moderación decide rechazarla con otro motivo.
      expect(
        (
          await como(c, moderador(mod), `select api.moderar_foto($1, 'rechazada', null, $2)`, [
            remoderada,
            'PRUEBA se ve una matrícula',
          ])
        ).error,
      ).toBeNull();
      await reabrir(c, mod, inc.incidencia_id);
      expect((await foto(c, panel)).estado_moderacion).toBe('rechazada');
      expect(await foto(c, remoderada)).toMatchObject({
        estado_moderacion: 'rechazada',
        motivo_rechazo: 'PRUEBA se ve una matrícula',
      });
      expect(
        (await auditoria(c, 'foto_no_restaurada_reapertura', remoderada))[0]!.detalles,
      ).toMatchObject({ motivo: 'moderada_despues_del_cierre' });
    });
  });
});

describe('permisos', () => {
  it('nadie salvo el propietario accede a las marcas ni ejecuta las funciones de disparador', async () => {
    await enTransaccion(async (c) => {
      const [t] = await admin<Record<string, boolean>>(
        c,
        `select has_table_privilege('anon', 'gsb.fotos_rechazo_cierre', 'select') as anon_sel,
                has_table_privilege('authenticated', 'gsb.fotos_rechazo_cierre', 'select') as auth_sel,
                has_table_privilege('authenticated', 'gsb.fotos_rechazo_cierre', 'insert,update,delete') as auth_esc,
                (select relrowsecurity from pg_class where oid = 'gsb.fotos_rechazo_cierre'::regclass) as rls`,
      );
      expect(t).toEqual({ anon_sel: false, auth_sel: false, auth_esc: false, rls: true });
      for (const fn of ['gsb.registrar_rechazo_cierre_foto()', 'gsb.reabrir_fotos_incidencia()']) {
        const [f] = await admin<Record<string, boolean>>(
          c,
          `select has_function_privilege('anon', $1, 'execute') as anon,
                  has_function_privilege('authenticated', $1, 'execute') as auth,
                  exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                          where p.oid = $1::regprocedure and a.grantee = 0) as publico,
                  (select prosecdef and 'search_path=""' = any (proconfig) from pg_proc
                   where oid = $1::regprocedure) as definer_seguro`,
          [fn],
        );
        expect(f, fn).toEqual({ anon: false, auth: false, publico: false, definer_seguro: true });
      }
    });
  });

  it('no cambia las funciones ni el disparador de 20261205100000', async () => {
    await enTransaccion(async (c) => {
      const antes = await admin(
        c,
        `select p.proname, md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where (n.nspname, p.proname) in (('gsb','cerrar_fotos_incidencia'), ('gsb','validar_cambio_incidencia'),
               ('gsb','foto_publica_retirable'), ('api','retirar_publicacion')) order by 1`,
      );
      await c.query(MIGRACION);
      const despues = await admin(
        c,
        `select p.proname, md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where (n.nspname, p.proname) in (('gsb','cerrar_fotos_incidencia'), ('gsb','validar_cambio_incidencia'),
               ('gsb','foto_publica_retirable'), ('api','retirar_publicacion')) order by 1`,
      );
      expect(despues).toEqual(antes);
      expect(antes).toHaveLength(4);
    });
  });
});

describe('casos anteriores e idempotencia de la migración', () => {
  it('se puede ejecutar dos veces y marca solo los rechazos automáticos anteriores', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const auto = await fotoPendiente(c, inc.incidencia_id);
      const manual = await fotoPendiente(c, inc.incidencia_id);
      for (const f of [auto, manual]) await enCuarentena(c, f);
      expect(
        (
          await como(c, moderador(mod), `select api.moderar_foto($1, 'rechazada', null, $2)`, [
            manual,
            'Incidencia rechazada: PRUEBA motivo escrito a mano',
          ])
        ).error,
      ).toBeNull();
      // Caso anterior a esta migración: el cierre rechazó la foto sin registrar la marca.
      await admin(c, `alter table gsb.fotos disable trigger fotos_registrar_rechazo_cierre`);
      await rechazar(c, mod, inc.incidencia_id);
      await admin(c, `alter table gsb.fotos enable trigger fotos_registrar_rechazo_cierre`);
      expect(
        await admin(c, `select 1 from gsb.fotos_rechazo_cierre where foto_id = $1`, [auto]),
      ).toHaveLength(0);

      await c.query(MIGRACION);
      await c.query(MIGRACION);

      const marcas = await admin<{ foto_id: string; origen: string }>(
        c,
        `select foto_id, origen from gsb.fotos_rechazo_cierre where incidencia_id = $1`,
        [inc.incidencia_id],
      );
      expect(marcas).toEqual([{ foto_id: auto, origen: 'anterior' }]);
      expect(await auditoria(c, 'marcar_rechazo_cierre_anterior', auto)).toHaveLength(1);
      expect(await auditoria(c, 'marcar_rechazo_cierre_anterior', manual)).toHaveLength(0);

      await reabrir(c, mod, inc.incidencia_id);
      expect((await foto(c, auto)).estado_moderacion).toBe('pendiente');
      expect((await foto(c, manual)).estado_moderacion).toBe('rechazada');
    });
  });

  it('marca también las fotos de la «Regularización P-34»', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const f = await fotoPendiente(c, inc.incidencia_id);
      await enCuarentena(c, f);
      await admin(c, `alter table gsb.incidencias disable trigger incidencias_cerrar_fotos`);
      await rechazar(c, mod, inc.incidencia_id);
      await admin(c, `alter table gsb.incidencias enable trigger incidencias_cerrar_fotos`);
      await c.query(
        readFileSync('supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql', 'utf8'),
      );
      expect((await foto(c, f)).motivo_rechazo).toMatch(/^Regularización P-34: /);
      await c.query(MIGRACION);
      await reabrir(c, mod, inc.incidencia_id);
      expect((await foto(c, f)).estado_moderacion).toBe('pendiente');
    });
  });
});
