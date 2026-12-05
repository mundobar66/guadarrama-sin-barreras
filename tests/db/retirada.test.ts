/**
 * GSB-073 · P-34 y retirada auditable de publicaciones
 * (migración 20261205100000_retirada_y_fotos_pendientes.sql).
 * Datos sintéticos «PRUEBA»; cada prueba se deshace al terminar.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ANON,
  PERMISO_DENEGADO,
  SERVICIO,
  admin,
  como,
  crearMiembro,
  crearUsuario,
  enTransaccion,
  fotoAprobada,
  moderador,
  publicar,
  registrarIncidencia,
  type Cliente,
} from './utilidades';

const MIGRACION = readFileSync(
  'supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql',
  'utf8',
);
const RETIRAR = `select * from api.retirar_publicacion($1, $2)`;
const MOTIVO = 'PRUEBA: publicada por error en una prueba';

async function fotoPendiente(c: Cliente, incidencia: string): Promise<string> {
  const r = await como<{ id: string }>(c, SERVICIO, `select gsb.registrar_foto($1, $2) as id`, [
    incidencia,
    `prueba/${incidencia}/${Math.random().toString(36).slice(2)}.jpg`,
  ]);
  if (r.error) throw r.error;
  return r.filas[0]!.id;
}

async function fotos(c: Cliente, incidencia: string) {
  return admin<{
    estado_moderacion: string;
    motivo_rechazo: string | null;
    moderada_por: string | null;
    ruta_publica: string | null;
  }>(
    c,
    `select estado_moderacion::text, motivo_rechazo, moderada_por, ruta_publica
     from gsb.fotos where incidencia_id = $1 order by subida_en`,
    [incidencia],
  );
}

async function estado(c: Cliente, incidencia: string) {
  const [f] = await admin<{ estado: string }>(
    c,
    `select estado::text from gsb.incidencias where id = $1`,
    [incidencia],
  );
  return f!.estado;
}

describe('P-34: fotos de incidencias cerradas sin publicar', () => {
  it('al rechazar, las fotos pendientes y aprobadas se rechazan con el comentario como motivo', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await fotoPendiente(c, inc.incidencia_id);
      await fotoAprobada(c, inc.incidencia_id, mod);
      const r = await como(
        c,
        moderador(mod),
        `select api.cambiar_estado($1, 'rechazada', 'PRUEBA no es una barrera')`,
        [inc.incidencia_id],
      );
      expect(r.error).toBeNull();
      const lista = await fotos(c, inc.incidencia_id);
      expect(lista).toHaveLength(2);
      for (const f of lista) {
        expect(f.estado_moderacion).toBe('rechazada');
        expect(f.motivo_rechazo).toBe('Incidencia rechazada: PRUEBA no es una barrera');
        expect(f.moderada_por).toBe(mod);
      }
    });
  });

  it('también al marcar como duplicada', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const original = await registrarIncidencia(c);
      await publicar(c, original.incidencia_id, mod);
      const inc = await registrarIncidencia(c);
      await fotoPendiente(c, inc.incidencia_id);
      const r = await como(
        c,
        moderador(mod),
        `select api.cambiar_estado($1, 'duplicada', 'PRUEBA repetida', $2)`,
        [inc.incidencia_id, original.incidencia_id],
      );
      expect(r.error).toBeNull();
      expect((await fotos(c, inc.incidencia_id))[0]!.estado_moderacion).toBe('rechazada');
      // La original publicada conserva su foto aprobada.
      expect((await fotos(c, original.incidencia_id))[0]!.estado_moderacion).toBe('aprobada');
    });
  });

  it('publicar no toca las fotos', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      expect((await fotos(c, inc.incidencia_id)).map((f) => f.estado_moderacion)).toEqual([
        'aprobada',
      ]);
    });
  });
});

describe('api.retirar_publicacion', () => {
  it('solo administración con MFA; nunca anon, moderación ni administración sin aal2', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const otro = await crearUsuario(c);
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      for (const quien of [ANON, moderador(otro), moderador(mod), moderador(adm, 'aal1')]) {
        const r = await como(c, quien, RETIRAR, [inc.incidencia_id, MOTIVO]);
        expect(r.error?.message).toMatch(PERMISO_DENEGADO);
      }
      expect(await estado(c, inc.incidencia_id)).toBe('publicada');
    });
  });

  it('retira: deja de ser pública, rechaza las fotos, devuelve sus rutas y lo registra todo', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      const publicas = async () =>
        (
          await como<{ codigo_publico: string }>(
            c,
            ANON,
            `select codigo_publico from api.incidencias_publicas()`,
          )
        ).filas.map((f) => f.codigo_publico);
      expect(await publicas()).toContain(inc.codigo_publico);
      const [rutaAntes] = (await fotos(c, inc.incidencia_id)).map((f) => f.ruta_publica);

      const r = await como<{ ruta_publica: string }>(c, moderador(adm), RETIRAR, [
        inc.incidencia_id,
        MOTIVO,
      ]);
      expect(r.error).toBeNull();
      expect(r.filas.map((f) => f.ruta_publica)).toEqual([rutaAntes]);

      expect(await estado(c, inc.incidencia_id)).toBe('rechazada');
      expect(await publicas()).not.toContain(inc.codigo_publico);
      const [foto] = await fotos(c, inc.incidencia_id);
      expect(foto!.estado_moderacion).toBe('rechazada');
      expect(foto!.motivo_rechazo).toBe(`Incidencia rechazada: Publicación retirada: ${MOTIVO}`);

      const [hist] = await admin<{
        estado_anterior: string;
        estado_nuevo: string;
        comentario: string;
        usuario_id: string;
      }>(
        c,
        `select estado_anterior::text, estado_nuevo::text, comentario, usuario_id from gsb.historial_estados
         where incidencia_id = $1 order by creado_en desc, id desc limit 1`,
        [inc.incidencia_id],
      );
      expect(hist).toEqual({
        estado_anterior: 'publicada',
        estado_nuevo: 'rechazada',
        comentario: `Publicación retirada: ${MOTIVO}`,
        usuario_id: adm,
      });
      const integro = await como<{ integro: boolean }>(
        c,
        moderador(adm),
        `select api.verificar_historial($1) as integro`,
        [inc.incidencia_id],
      );
      expect(integro.error).toBeNull();
      expect(JSON.stringify(integro.filas[0])).toMatch(/true/);

      const [aud] = await admin<{
        usuario_id: string;
        rol_en_el_momento: string;
        detalles: Record<string, unknown>;
      }>(
        c,
        `select usuario_id, rol_en_el_momento::text, detalles from gsb.auditoria
         where accion = 'retirar_publicacion' and entidad_id = $1`,
        [inc.incidencia_id],
      );
      expect(aud).toMatchObject({ usuario_id: adm, rol_en_el_momento: 'administrador' });
      expect(aud!.detalles).toMatchObject({
        codigo: inc.codigo_publico,
        estado_anterior: 'publicada',
        motivo: MOTIVO,
        fotos_publicas: [rutaAntes],
      });
    });
  });

  it('exige motivo de 10 caracteres y una incidencia pública', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const pendiente = await registrarIncidencia(c);
      const r1 = await como(c, moderador(adm), RETIRAR, [pendiente.incidencia_id, MOTIVO]);
      expect(r1.error?.message).toMatch(/Solo se puede retirar una incidencia publicada/);
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      const r2 = await como(c, moderador(adm), RETIRAR, [inc.incidencia_id, 'corto']);
      expect(r2.error?.message).toMatch(/al menos 10 caracteres/);
      expect(await estado(c, inc.incidencia_id)).toBe('publicada');
    });
  });

  it('fuera de retirar_publicacion, pasar de publicada a rechazada sigue prohibido (también para administración)', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      for (const quien of [moderador(mod), moderador(adm)]) {
        const r = await como(
          c,
          quien,
          `select api.cambiar_estado($1, 'rechazada', 'PRUEBA intento directo')`,
          [inc.incidencia_id],
        );
        expect(r.error?.message).toMatch(/Transición de estado no permitida/);
      }
      // La marca de sesión tampoco sirve sin ser administración con aal2.
      const r = await como(
        c,
        moderador(mod),
        `select set_config('gsb.retirada_publicacion', 'on', true), api.cambiar_estado($1, 'rechazada', 'PRUEBA con marca')`,
        [inc.incidencia_id],
      );
      expect(r.error?.message).toMatch(/Transición de estado no permitida/);
      expect(await estado(c, inc.incidencia_id)).toBe('publicada');
    });
  });

  it('solo authenticated puede ejecutarla (anon y PUBLIC no)', async () => {
    await enTransaccion(async (c) => {
      const [f] = await admin<{ anon: boolean; auth: boolean; publico: boolean }>(
        c,
        `select has_function_privilege('anon', 'api.retirar_publicacion(uuid, text)', 'execute') as anon,
                has_function_privilege('authenticated', 'api.retirar_publicacion(uuid, text)', 'execute') as auth,
                exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                        where p.oid = 'api.retirar_publicacion(uuid, text)'::regprocedure and a.grantee = 0) as publico`,
      );
      expect(f).toEqual({ anon: false, auth: true, publico: false });
    });
  });
});

describe('borrado de archivos públicos que ya no deben serlo', () => {
  const BORRAR = `delete from storage.objects where bucket_id = 'fotos-publicas' and name = $1 returning name`;

  it('se pueden borrar tras la retirada; nunca los de fotos publicadas o aprobadas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const adm = await crearMiembro(c, 'administrador');
      const otro = await crearUsuario(c);
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      const ruta = (await fotos(c, inc.incidencia_id))[0]!.ruta_publica!;
      // Foto aprobada de una incidencia aún pendiente (lista para publicar): no se puede borrar.
      const pendiente = await registrarIncidencia(c);
      await fotoAprobada(c, pendiente.incidencia_id, mod);
      const rutaPendiente = (await fotos(c, pendiente.incidencia_id))[0]!.ruta_publica!;
      await admin(
        c,
        `insert into storage.objects (bucket_id, name) values ('fotos-publicas', $1), ('fotos-publicas', $2)`,
        [ruta, rutaPendiente],
      );

      for (const quien of [ANON, moderador(otro), moderador(mod), moderador(adm)]) {
        expect((await como(c, quien, BORRAR, [ruta])).filas, 'publicada').toHaveLength(0);
        expect((await como(c, quien, BORRAR, [rutaPendiente])).filas, 'aprobada').toHaveLength(0);
      }

      expect(
        (await como(c, moderador(adm), RETIRAR, [inc.incidencia_id, MOTIVO])).error,
      ).toBeNull();
      for (const quien of [ANON, moderador(otro), moderador(mod, 'aal1')]) {
        expect((await como(c, quien, BORRAR, [ruta])).filas).toHaveLength(0);
      }
      expect((await como(c, moderador(mod), BORRAR, [ruta])).filas).toEqual([{ name: ruta }]);
      expect((await como(c, moderador(mod), BORRAR, [rutaPendiente])).filas).toHaveLength(0);
    });
  });
});

describe('regularización e idempotencia de la migración', () => {
  it('se puede volver a ejecutar y regulariza fotos de incidencias ya cerradas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const foto = await fotoPendiente(c, inc.incidencia_id);
      // Caso anterior a la migración: se rechazó la incidencia sin el disparador.
      await admin(c, `alter table gsb.incidencias disable trigger incidencias_cerrar_fotos`);
      expect(
        (
          await como(
            c,
            moderador(mod),
            `select api.cambiar_estado($1, 'rechazada', 'PRUEBA antigua')`,
            [inc.incidencia_id],
          )
        ).error,
      ).toBeNull();
      await admin(c, `alter table gsb.incidencias enable trigger incidencias_cerrar_fotos`);
      expect((await fotos(c, inc.incidencia_id))[0]!.estado_moderacion).toBe('pendiente');

      await c.query(MIGRACION);
      await c.query(MIGRACION);

      const [f] = await fotos(c, inc.incidencia_id);
      expect(f!.estado_moderacion).toBe('rechazada');
      expect(f!.motivo_rechazo).toBe('Regularización P-34: la incidencia ya estaba rechazada');
      const aud = await admin(
        c,
        `select 1 from gsb.auditoria where accion = 'regularizar_foto_p34' and entidad_id = $1`,
        [foto],
      );
      expect(aud).toHaveLength(1);
    });
  });
});
