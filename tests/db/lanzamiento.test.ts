/**
 * Migración del lanzamiento: puente del servidor, límite de envíos y funciones de moderación.
 * Todos los datos son sintéticos ("PRUEBA") y la transacción se deshace al terminar.
 */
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
  moderador,
  type Cliente,
  type IncidenciaCreada,
} from './utilidades';

const ENVIAR = `select * from api.servidor_registrar_incidencia(
  p_cliente => $1, p_titulo => 'PRUEBA bordillo sin rebaje',
  p_descripcion => 'PRUEBA: descripción sintética de una barrera, no real',
  p_lat => 40.672, p_lng => -4.089, p_categorias => '{aceras-pavimentos}',
  p_foto_no_aportada => $2)`;

async function enviar(c: Cliente, cliente = '203.0.113.7', sinFoto = false) {
  return como<IncidenciaCreada>(c, SERVICIO, ENVIAR, [cliente, sinFoto]);
}

describe('puente del servidor (api.servidor_*)', () => {
  it('solo service_role puede ejecutarlo; anon y el equipo no', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, moderador(mod)]) {
        const r = await como(c, quien, ENVIAR, ['203.0.113.7', false]);
        expect(r.error?.message).toMatch(PERMISO_DENEGADO);
        for (const sql of [
          `select api.servidor_registrar_foto(gen_random_uuid(), 'x/y.jpg')`,
          `select * from api.servidor_foto_pendiente(gen_random_uuid())`,
          `select api.servidor_marcar_foto_procesada(gen_random_uuid(), 'x/y.jpg')`,
        ]) {
          expect((await como(c, quien, sql)).error?.message, sql).toMatch(PERMISO_DENEGADO);
        }
      }
      const ok = await enviar(c);
      expect(ok.error).toBeNull();
      expect(ok.filas[0]!.codigo_publico).toMatch(/^GSB-\d{4}-\d{6}$/);
      expect(ok.filas[0]!.codigo_seguimiento).toBeTruthy();
    });
  });

  it('las incidencias recibidas quedan pendientes de revisión y no son públicas', async () => {
    await enTransaccion(async (c) => {
      const inc = (await enviar(c)).filas[0]!;
      const [fila] = await admin<{ estado: string }>(
        c,
        `select estado from gsb.incidencias where id = $1`,
        [inc.incidencia_id],
      );
      expect(fila!.estado).toBe('pendiente_revision');
      const pub = await como(c, ANON, `select api.incidencia_publica($1) as d`, [
        inc.codigo_publico,
      ]);
      expect((pub.filas[0] as { d: unknown }).d).toBeNull();
    });
  });

  it('no guarda la IP, solo una clave seudonimizada de 32 bytes', async () => {
    await enTransaccion(async (c) => {
      await enviar(c, '203.0.113.99');
      const filas = await admin<{ clave: Buffer }>(
        c,
        `select clave_cliente as clave from gsb.envios_recientes`,
      );
      expect(filas).toHaveLength(1);
      expect(filas[0]!.clave).toHaveLength(32);
      expect(filas[0]!.clave.toString('latin1')).not.toContain('203.0.113.99');
    });
  });

  it('limita los envíos por cliente (5 por hora) sin afectar a otros clientes', async () => {
    await enTransaccion(async (c) => {
      for (let i = 0; i < 5; i++) {
        expect((await enviar(c, '203.0.113.7')).error, `envío ${i + 1}`).toBeNull();
      }
      const bloqueado = await enviar(c, '203.0.113.7');
      expect(bloqueado.error?.code).toBe('GS429');
      expect((await enviar(c, '203.0.113.8')).error).toBeNull();
    });
  });

  it('aplica un límite global por hora', async () => {
    await enTransaccion(async (c) => {
      await admin(
        c,
        `update gsb.configuracion set valor = '3' where clave = 'envios_max_globales_hora'`,
      );
      for (let i = 0; i < 3; i++) expect((await enviar(c, `203.0.113.${i}`)).error).toBeNull();
      expect((await enviar(c, '203.0.113.50')).error?.code).toBe('GS429');
    });
  });

  it('las fotos solo se añaden a incidencias recién recibidas y pendientes', async () => {
    await enTransaccion(async (c) => {
      const inc = (await enviar(c)).filas[0]!;
      const foto = await como<{ id: string }>(
        c,
        SERVICIO,
        `select api.servidor_registrar_foto($1, $2) as id`,
        [inc.incidencia_id, `${inc.incidencia_id}/a.jpg`],
      );
      expect(foto.error).toBeNull();

      const mod = await crearMiembro(c, 'moderador');
      await como(c, moderador(mod), `select api.cambiar_estado($1, 'rechazada', 'PRUEBA')`, [
        inc.incidencia_id,
      ]);
      const tarde = await como(c, SERVICIO, `select api.servidor_registrar_foto($1, $2)`, [
        inc.incidencia_id,
        `${inc.incidencia_id}/b.jpg`,
      ]);
      expect(tarde.error?.message).toMatch(/no admite/);
    });
  });
});

describe('moderación de fotos de punta a punta', () => {
  it('foto en cuarentena → copia procesada → aprobada → incidencia publicada con foto', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = (await enviar(c)).filas[0]!;
      const ruta = `${inc.incidencia_id}/foto-1.jpg`;
      const [{ id: foto }] = (
        await como<{ id: string }>(
          c,
          SERVICIO,
          `select api.servidor_registrar_foto($1, $2) as id`,
          [inc.incidencia_id, ruta],
        )
      ).filas as [{ id: string }];

      // El equipo ve la foto en cuarentena; anon no.
      expect(
        (await como(c, ANON, `select * from api.fotos_moderacion($1)`, [inc.incidencia_id])).error
          ?.message,
      ).toMatch(PERMISO_DENEGADO);
      const lista = await como<{ id: string; estado_moderacion: string; ruta_cuarentena: string }>(
        c,
        moderador(mod),
        `select * from api.fotos_moderacion($1)`,
        [inc.incidencia_id],
      );
      expect(lista.filas).toMatchObject([
        { id: foto, estado_moderacion: 'pendiente', ruta_cuarentena: ruta },
      ]);

      const pendiente = await como<{ ruta_cuarentena: string }>(
        c,
        SERVICIO,
        `select * from api.servidor_foto_pendiente($1)`,
        [foto],
      );
      expect(pendiente.filas[0]!.ruta_cuarentena).toBe(ruta);

      expect(
        (await como(c, SERVICIO, `select api.servidor_marcar_foto_procesada($1, $2)`, [foto, ruta]))
          .error,
      ).toBeNull();
      expect(
        (
          await como(c, moderador(mod), `select api.moderar_foto($1, 'aprobada', $2)`, [
            foto,
            'PRUEBA: bordillo alto sin rebaje',
          ])
        ).error,
      ).toBeNull();
      // Ya moderada: deja de estar pendiente para el servidor.
      expect(
        (await como(c, SERVICIO, `select * from api.servidor_foto_pendiente($1)`, [foto])).filas,
      ).toEqual([]);

      const pub = await como(c, moderador(mod), `select api.cambiar_estado($1, 'publicada', $2)`, [
        inc.incidencia_id,
        'PRUEBA validada',
      ]);
      expect(pub.error).toBeNull();
      const det = await como<{ d: { fotos: { ruta: string; texto_alternativo: string }[] } }>(
        c,
        ANON,
        `select api.incidencia_publica($1) as d`,
        [inc.codigo_publico],
      );
      expect(det.filas[0]!.d.fotos).toEqual([
        expect.objectContaining({ ruta, texto_alternativo: 'PRUEBA: bordillo alto sin rebaje' }),
      ]);
    });
  });

  it('si todas las fotos se rechazan, se puede publicar marcándola sin foto', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = (await enviar(c)).filas[0]!;
      const [{ id: foto }] = (
        await como<{ id: string }>(
          c,
          SERVICIO,
          `select api.servidor_registrar_foto($1, $2) as id`,
          [inc.incidencia_id, `${inc.incidencia_id}/f.jpg`],
        )
      ).filas as [{ id: string }];
      await como(c, moderador(mod), `select api.moderar_foto($1, 'rechazada', null, $2)`, [
        foto,
        'Aparece una persona reconocible',
      ]);
      const sin = await como(c, moderador(mod), `select api.cambiar_estado($1, 'publicada', $2)`, [
        inc.incidencia_id,
        'PRUEBA',
      ]);
      expect(sin.error?.message).toMatch(/fotograf/);

      expect(
        (await como(c, ANON, `select api.marcar_sin_foto($1, 'x x x')`, [inc.incidencia_id])).error
          ?.message,
      ).toMatch(PERMISO_DENEGADO);
      expect(
        (await como(c, moderador(mod), `select api.marcar_sin_foto($1, '')`, [inc.incidencia_id]))
          .error?.message,
      ).toMatch(/motivo/);
      expect(
        (
          await como(c, moderador(mod), `select api.marcar_sin_foto($1, $2)`, [
            inc.incidencia_id,
            'Fotografías rechazadas por privacidad',
          ])
        ).error,
      ).toBeNull();
      expect(
        (
          await como(c, moderador(mod), `select api.cambiar_estado($1, 'publicada', $2)`, [
            inc.incidencia_id,
            'PRUEBA',
          ])
        ).error,
      ).toBeNull();

      // Ya publicada: no se puede volver a marcar.
      expect(
        (
          await como(c, moderador(mod), `select api.marcar_sin_foto($1, $2)`, [
            inc.incidencia_id,
            'otra vez',
          ])
        ).error?.message,
      ).toMatch(/ya revisada/);
      const audit = await admin(
        c,
        `select 1 from gsb.auditoria where accion = 'marcar_sin_foto' and entidad_id = $1`,
        [inc.incidencia_id],
      );
      expect(audit).toHaveLength(1);
    });
  });

  it('sin MFA (aal1) el equipo no accede a las fotos de moderación', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = (await enviar(c)).filas[0]!;
      const r = await como(c, moderador(mod, 'aal1'), `select * from api.fotos_moderacion($1)`, [
        inc.incidencia_id,
      ]);
      expect(r.error?.message).toMatch(/multifactor/);
      const ajeno = await crearUsuario(c);
      const r2 = await como(c, moderador(ajeno), `select * from api.fotos_moderacion($1)`, [
        inc.incidencia_id,
      ]);
      expect(r2.error?.message).toMatch(PERMISO_DENEGADO);
    });
  });
});

describe('plazos de conservación provisionales (GSB-046)', () => {
  it('contactos 365 días y fotos rechazadas 30 días, ninguno aprobado por VXG', async () => {
    await enTransaccion(async (c) => {
      const filas = await admin<{ clave: string; valor: number; aprobado_por_vxg: boolean }>(
        c,
        `select clave, valor, aprobado_por_vxg from gsb.configuracion
         where clave in ('conservacion_contactos_dias', 'conservacion_fotos_rechazadas_dias')
         order by clave`,
      );
      expect(filas).toEqual([
        { clave: 'conservacion_contactos_dias', valor: 365, aprobado_por_vxg: false },
        { clave: 'conservacion_fotos_rechazadas_dias', valor: 30, aprobado_por_vxg: false },
      ]);
    });
  });
});

describe('refuerzos de la revisión de la PR #5 (GSB-025)', () => {
  it('no se puede marcar «sin foto» mientras queden fotos pendientes de moderar', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = (await enviar(c)).filas[0]!;
      await como(c, SERVICIO, `select api.servidor_registrar_foto($1, $2)`, [
        inc.incidencia_id,
        `${inc.incidencia_id}/p.jpg`,
      ]);
      const r = await como(c, moderador(mod), `select api.marcar_sin_foto($1, $2)`, [
        inc.incidencia_id,
        'PRUEBA sin fotos',
      ]);
      expect(r.error?.message).toMatch(/pendientes de moderar/);
      const pub = await como(c, moderador(mod), `select api.cambiar_estado($1, 'publicada', $2)`, [
        inc.incidencia_id,
        'PRUEBA',
      ]);
      expect(pub.error).not.toBeNull();
    });
  });

  it('la purga periódica borra la huella de envíos de más de un día', async () => {
    await enTransaccion(async (c) => {
      await enviar(c, '203.0.113.20');
      await enviar(c, '203.0.113.21');
      await admin(
        c,
        `update gsb.envios_recientes set creado_en = now() - interval '2 days'
         where ctid = (select ctid from gsb.envios_recientes limit 1)`,
      );
      const [res] = await admin<{ r: { envios_recientes: number } }>(
        c,
        `select gsb.purgar_datos_caducados() as r`,
      );
      expect(res!.r.envios_recientes).toBe(1);
      expect(await admin(c, `select 1 from gsb.envios_recientes`)).toHaveLength(1);
    });
  });

  it('el límite de envíos toma un bloqueo para evitar carreras', async () => {
    await enTransaccion(async (c) => {
      const [f] = await admin<{ def: string }>(
        c,
        `select pg_get_functiondef('api.servidor_registrar_incidencia'::regproc) as def`,
      );
      expect(f!.def).toContain('pg_advisory_xact_lock');
    });
  });
});
