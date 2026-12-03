import { describe, expect, it } from 'vitest';
import {
  ANON,
  admin,
  como,
  crearMiembro,
  crearUsuario,
  enTransaccion,
  fotoAprobada,
  moderador,
  publicar,
  registrarIncidencia,
} from './utilidades';

const cambiar = (estado: string, comentario = 'Cambio de prueba') =>
  `select api.cambiar_estado($1, '${estado}', '${comentario}')`;

describe('manipulación de estados', () => {
  it('rechaza transiciones no permitidas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      for (const estado of ['comunicada', 'en_proceso', 'solucionada', 'documentada']) {
        const r = await como(c, moderador(mod), cambiar(estado), [inc.incidencia_id]);
        expect(r.error?.message, estado).toMatch(/Transición de estado no permitida/);
      }
    });
  });

  it('no publica sin fotografía aprobada salvo que se indicara que no se pudo aportar', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const conFoto = await registrarIncidencia(c);
      const r = await como(c, moderador(mod), cambiar('publicada'), [conFoto.incidencia_id]);
      expect(r.error?.message).toMatch(/fotografía aprobada/);

      const sinFoto = await registrarIncidencia(c, { sinFoto: true });
      expect(
        (await como(c, moderador(mod), cambiar('publicada'), [sinFoto.incidencia_id])).error,
      ).toBeNull();
    });
  });

  it('exige comentario en cada cambio de estado', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c, { sinFoto: true });
      const r = await como(c, moderador(mod), `select api.cambiar_estado($1, 'publicada', '  ')`, [
        inc.incidencia_id,
      ]);
      expect(r.error?.message).toMatch(/comentario/);
    });
  });

  it('una foto no puede aprobarse sin procesar en entorno de confianza ni sin texto alternativo', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const [{ id }] = (
        await como<{ id: string }>(
          c,
          { rol: 'service_role' },
          `select gsb.registrar_foto($1, 'q/sin-procesar.jpg') as id`,
          [inc.incidencia_id],
        )
      ).filas as [{ id: string }];
      const sinProcesar = await como(
        c,
        moderador(mod),
        `select api.moderar_foto($1, 'aprobada', 'Texto alternativo')`,
        [id],
      );
      expect(sinProcesar.error?.message).toMatch(/aprobada_completa/);

      await como(
        c,
        { rol: 'service_role' },
        `select gsb.marcar_foto_procesada($1, 'p/procesada.jpg')`,
        [id],
      );
      const sinAlt = await como(c, moderador(mod), `select api.moderar_foto($1, 'aprobada', '')`, [
        id,
      ]);
      expect(sinAlt.error?.message).toMatch(/aprobada_completa/);
    });
  });

  it('no permite marcar "solucionada" sin comprobación registrada con resultado "resuelta"', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);

      const sin = await como(c, moderador(mod), cambiar('solucionada'), [inc.incidencia_id]);
      expect(sin.error?.message).toMatch(/sin una comprobación/);

      await como(
        c,
        moderador(mod),
        `select api.registrar_comprobacion($1, 'parcial', 'visita_presencial', current_date)`,
        [inc.incidencia_id],
      );
      const parcial = await como(c, moderador(mod), cambiar('solucionada'), [inc.incidencia_id]);
      expect(parcial.error?.message).toMatch(/sin una comprobación/);

      const ok = await como(
        c,
        moderador(mod),
        `select api.registrar_comprobacion($1, 'resuelta', 'visita_presencial', current_date)`,
        [inc.incidencia_id],
      );
      expect(ok.error).toBeNull();
      expect(
        (await como(c, moderador(mod), cambiar('solucionada'), [inc.incidencia_id])).error,
      ).toBeNull();
    });
  });

  it('tras reabrir, volver a "solucionada" exige una comprobación nueva', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      await como(
        c,
        moderador(mod),
        `select api.registrar_comprobacion($1, 'resuelta', 'visita_presencial', current_date)`,
        [inc.incidencia_id],
      );
      expect(
        (await como(c, moderador(mod), cambiar('solucionada'), [inc.incidencia_id])).error,
      ).toBeNull();
      expect(
        (await como(c, moderador(mod), cambiar('en_proceso', 'Reapertura'), [inc.incidencia_id]))
          .error,
      ).toBeNull();
      const otraVez = await como(c, moderador(mod), cambiar('solucionada'), [inc.incidencia_id]);
      expect(otraVez.error?.message).toMatch(/sin una comprobación/);
    });
  });

  it('la comprobación por fotografía exige una foto "después" aprobada de la misma incidencia', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      const fotoAntes = await fotoAprobada(c, inc.incidencia_id, mod, 'antes');
      const mal = await como(
        c,
        moderador(mod),
        `select api.registrar_comprobacion($1, 'resuelta', 'fotografia_despues', current_date, null, $2)`,
        [inc.incidencia_id, fotoAntes],
      );
      expect(mal.error?.message).toMatch(/foto "después" aprobada/);
      const fotoDespues = await fotoAprobada(c, inc.incidencia_id, mod, 'despues');
      const bien = await como(
        c,
        moderador(mod),
        `select api.registrar_comprobacion($1, 'resuelta', 'fotografia_despues', current_date, null, $2)`,
        [inc.incidencia_id, fotoDespues],
      );
      expect(bien.error).toBeNull();
    });
  });

  it('duplicada exige remitir a otra incidencia válida', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const original = await registrarIncidencia(c);
      const copia = await registrarIncidencia(c);
      const sin = await como(
        c,
        moderador(mod),
        `select api.cambiar_estado($1, 'duplicada', 'Duplicada')`,
        [copia.incidencia_id],
      );
      expect(sin.error?.message).toMatch(/remitir a otra incidencia/);
      const con = await como(
        c,
        moderador(mod),
        `select api.cambiar_estado($1, 'duplicada', 'Duplicada', $2)`,
        [copia.incidencia_id, original.incidencia_id],
      );
      expect(con.error).toBeNull();
    });
  });

  it('los identificadores son inmutables incluso para el propietario de la BD', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      await c.query('savepoint s');
      await expect(
        c.query(`update gsb.incidencias set codigo_publico = 'GSB-2026-999999' where id = $1`, [
          inc.incidencia_id,
        ]),
      ).rejects.toThrow(/No se pueden modificar/);
      await c.query('rollback to savepoint s');
    });
  });
});

describe('actuaciones VXG / Ayuntamiento', () => {
  it('una actuación del Ayuntamiento exige acreditación; una de VXG no', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const sinAcreditar = await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'ayuntamiento', 'Reparación del bordillo', current_date)`,
        [inc.incidencia_id],
      );
      expect(sinAcreditar.error?.message).toMatch(/ayuntamiento_acreditado/);
      const acreditada = await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'ayuntamiento', 'Reparación del bordillo', current_date, 'Registro de salida PRUEBA-0001')`,
        [inc.incidencia_id],
      );
      expect(acreditada.error).toBeNull();
      const vxg = await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'vxg', 'Escrito presentado por VXG', current_date)`,
        [inc.incidencia_id],
      );
      expect(vxg.error).toBeNull();
    });
  });

  it('la ficha pública distingue la autoría y no muestra actuaciones internas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'vxg', 'Escrito de VXG', current_date)`,
        [inc.incidencia_id],
      );
      await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'ayuntamiento', 'Obra municipal', current_date, 'Resolución PRUEBA-7')`,
        [inc.incidencia_id],
      );
      await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'vxg', 'Nota interna', current_date, null, false)`,
        [inc.incidencia_id],
      );
      const r = await como<{
        d: { actuaciones: { autor: string; acreditada: boolean; descripcion: string }[] };
      }>(c, ANON, `select api.incidencia_publica($1) as d`, [inc.codigo_publico]);
      const acts = r.filas[0]!.d.actuaciones;
      expect(acts).toHaveLength(2);
      expect(acts.find((a) => a.autor === 'vxg')!.acreditada).toBe(false);
      expect(acts.find((a) => a.autor === 'ayuntamiento')!.acreditada).toBe(true);
      expect(JSON.stringify(acts)).not.toContain('Nota interna');
    });
  });
});

describe('integridad de los historiales', () => {
  it('registra cada cambio con estado anterior, nuevo, comentario y autor', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      await como(c, moderador(mod), cambiar('documentada', 'Documentación completa'), [
        inc.incidencia_id,
      ]);
      const filas = await admin<{
        estado_anterior: string | null;
        estado_nuevo: string;
        comentario: string;
        usuario_id: string | null;
      }>(
        c,
        `select estado_anterior, estado_nuevo, comentario, usuario_id from gsb.historial_estados where incidencia_id = $1 order by id`,
        [inc.incidencia_id],
      );
      expect(filas).toEqual([
        {
          estado_anterior: null,
          estado_nuevo: 'pendiente_revision',
          comentario: 'Incidencia recibida',
          usuario_id: null,
        },
        {
          estado_anterior: 'pendiente_revision',
          estado_nuevo: 'publicada',
          comentario: 'Validada en prueba',
          usuario_id: mod,
        },
        {
          estado_anterior: 'publicada',
          estado_nuevo: 'documentada',
          comentario: 'Documentación completa',
          usuario_id: mod,
        },
      ]);
      const audit = await admin(
        c,
        `select 1 from gsb.auditoria where accion = 'cambiar_estado' and entidad_id = $1`,
        [inc.incidencia_id],
      );
      expect(audit).toHaveLength(2);
    });
  });

  it('el historial, la auditoría, las actuaciones y las comprobaciones no se pueden modificar ni borrar (ni siquiera el propietario)', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      await como(
        c,
        moderador(mod),
        `select api.registrar_actuacion($1, 'vxg', 'Escrito de VXG', current_date)`,
        [inc.incidencia_id],
      );
      await como(
        c,
        moderador(mod),
        `select api.registrar_comprobacion($1, 'parcial', 'visita_presencial', current_date)`,
        [inc.incidencia_id],
      );
      for (const sql of [
        `update gsb.historial_estados set comentario = 'alterado'`,
        `delete from gsb.historial_estados`,
        `truncate gsb.historial_estados cascade`,
        `update gsb.auditoria set accion = 'alterada'`,
        `delete from gsb.auditoria`,
        `update gsb.actuaciones set descripcion = 'alterada'`,
        `delete from gsb.comprobaciones`,
      ]) {
        await c.query('savepoint s');
        await expect(c.query(sql), sql).rejects.toThrow(/solo inserción/);
        await c.query('rollback to savepoint s');
      }
    });
  });

  it('la cadena de hashes detecta alteraciones', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      await publicar(c, inc.incidencia_id, mod);
      const antes = await como<{ v: boolean }>(
        c,
        moderador(mod),
        `select api.verificar_historial($1) as v`,
        [inc.incidencia_id],
      );
      expect(antes.filas[0]!.v).toBe(true);

      // Simula una manipulación con acceso de superusuario saltándose los disparadores.
      await admin(c, `alter table gsb.historial_estados disable trigger historial_solo_insercion`);
      await admin(
        c,
        `update gsb.historial_estados set comentario = 'alterado' where incidencia_id = $1 and estado_nuevo = 'publicada'`,
        [inc.incidencia_id],
      );
      await admin(c, `alter table gsb.historial_estados enable trigger historial_solo_insercion`);

      const despues = await como<{ v: boolean }>(
        c,
        moderador(mod),
        `select api.verificar_historial($1) as v`,
        [inc.incidencia_id],
      );
      expect(despues.filas[0]!.v).toBe(false);
    });
  });

  it('un usuario sin rol no puede verificar ni leer el historial', async () => {
    await enTransaccion(async (c) => {
      const inc = await registrarIncidencia(c);
      const u = await crearUsuario(c);
      expect(
        (await como(c, moderador(u), `select api.verificar_historial($1)`, [inc.incidencia_id]))
          .error,
      ).not.toBeNull();
      expect(
        (await como(c, moderador(u), `select * from gsb.historial_estados`)).filas,
      ).toHaveLength(0);
    });
  });
});
