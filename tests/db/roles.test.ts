import { describe, expect, it } from 'vitest';
import {
  PERMISO_DENEGADO,
  admin,
  como,
  crearMiembro,
  crearUsuario,
  enTransaccion,
  moderador,
  registrarIncidencia,
} from './utilidades';

describe('moderadores', () => {
  it('con MFA pueden ver la bandeja y leer incidencias', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const bandeja = await como<{ codigo_publico: string }>(
        c,
        moderador(mod),
        `select * from api.bandeja_moderacion()`,
      );
      expect(bandeja.error).toBeNull();
      expect(bandeja.filas.map((f) => f.codigo_publico)).toContain(inc.codigo_publico);
      const directa = await como(c, moderador(mod), `select id from gsb.incidencias`);
      expect(directa.filas.length).toBeGreaterThan(0);
    });
  });

  it('no pueden leer la auditoría ni la configuración', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      await registrarIncidencia(c);
      for (const tabla of ['auditoria', 'configuracion']) {
        const cols = tabla === 'configuracion' ? 'clave' : '*';
        const r = await como(c, moderador(mod), `select ${cols} from gsb.${tabla}`);
        expect(r.filas, tabla).toHaveLength(0);
      }
    });
  });

  it('no pueden escribir directamente en ninguna tabla', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c);
      const intentos = [
        [`update gsb.incidencias set estado = 'publicada' where id = $1`, [inc.incidencia_id]],
        [`delete from gsb.incidencias where id = $1`, [inc.incidencia_id]],
        [`delete from gsb.historial_estados where incidencia_id = $1`, [inc.incidencia_id]],
        [
          `insert into gsb.actuaciones (incidencia_id, autor, descripcion, fecha, registrada_por)
          values ($1, 'vxg', 'directa', current_date, gen_random_uuid())`,
          [inc.incidencia_id],
        ],
        [
          `insert into gsb.comprobaciones (incidencia_id, resultado, metodo, fecha, comprobada_por)
          values ($1, 'resuelta', 'visita_presencial', current_date, gen_random_uuid())`,
          [inc.incidencia_id],
        ],
      ] as const;
      for (const [sql, params] of intentos) {
        const r = await como(c, moderador(mod), sql, [...params]);
        expect(r.error?.message, sql).toMatch(/permission denied/);
      }
    });
  });
});

describe('administradores', () => {
  it('con MFA pueden asignar y revocar roles, y queda auditado', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      const u = await crearUsuario(c);
      expect(
        (await como(c, moderador(adm), `select api.asignar_rol($1, 'moderador')`, [u])).error,
      ).toBeNull();
      expect(
        (await como(c, moderador(u), `select * from api.bandeja_moderacion()`)).error,
      ).toBeNull();
      expect((await como(c, moderador(adm), `select api.revocar_rol($1)`, [u])).error).toBeNull();

      const audit = await como<{ accion: string; usuario_id: string; rol_en_el_momento: string }>(
        c,
        moderador(adm),
        `select accion, usuario_id, rol_en_el_momento from gsb.auditoria where entidad_id = $1 order by id`,
        [u],
      );
      expect(audit.filas.map((f) => f.accion)).toEqual(['asignar_rol', 'revocar_rol']);
      expect(
        audit.filas.every((f) => f.usuario_id === adm && f.rol_en_el_momento === 'administrador'),
      ).toBe(true);
    });
  });

  it('pueden leer la configuración, pero no la sal de seudonimización', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      const r = await como<{ clave: string }>(
        c,
        moderador(adm),
        `select clave from gsb.configuracion`,
      );
      const claves = r.filas.map((f) => f.clave);
      expect(claves).toContain('conservacion_contactos_dias');
      expect(claves).not.toContain('sal_seudonimizacion');
      const cambio = await como(
        c,
        moderador(adm),
        `select api.actualizar_configuracion('sal_seudonimizacion', '"x"')`,
      );
      expect(cambio.error?.message).toMatch(/no se puede modificar/);
    });
  });

  it('pueden ajustar los plazos de conservación (configurables) y queda auditado', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      const r = await como(
        c,
        moderador(adm),
        `select api.actualizar_configuracion('conservacion_contactos_dias', '180', true)`,
      );
      expect(r.error).toBeNull();
      const [cfg] = await admin<{ valor: number; aprobado_por_vxg: boolean }>(
        c,
        `select valor, aprobado_por_vxg from gsb.configuracion where clave = 'conservacion_contactos_dias'`,
      );
      expect(cfg).toEqual({ valor: 180, aprobado_por_vxg: true });
      const [audit] = await admin<{ detalles: { anterior: number; nuevo: number } }>(
        c,
        `select detalles from gsb.auditoria where accion = 'actualizar_configuracion'`,
      );
      expect(audit!.detalles.anterior).toBe(365);
      expect(audit!.detalles.nuevo).toBe(180);
    });
  });
});

describe('escalada de privilegios', () => {
  it('un moderador no puede ascenderse ni asignar roles', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const otro = await crearUsuario(c);
      for (const [sql, params] of [
        [`select api.asignar_rol($1, 'administrador')`, [mod]],
        [`select api.asignar_rol($1, 'moderador')`, [otro]],
      ] as const) {
        const r = await como(c, moderador(mod), sql, [...params]);
        expect(r.error?.message).toMatch(/reservada a administradores/);
      }
      const [fila] = await admin<{ rol: string }>(
        c,
        `select rol from gsb.miembros_equipo where usuario_id = $1`,
        [mod],
      );
      expect(fila!.rol).toBe('moderador');
    });
  });

  it('un administrador no puede cambiar ni revocar su propio rol', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      expect(
        (await como(c, moderador(adm), `select api.asignar_rol($1, 'moderador')`, [adm])).error
          ?.message,
      ).toMatch(/propio rol/);
      expect(
        (await como(c, moderador(adm), `select api.revocar_rol($1)`, [adm])).error?.message,
      ).toMatch(/propio acceso/);
    });
  });

  it('nadie puede insertarse en el equipo escribiendo en la tabla', async () => {
    await enTransaccion(async (c) => {
      const u = await crearUsuario(c);
      const r = await como(
        c,
        moderador(u),
        `insert into gsb.miembros_equipo (usuario_id, rol) values ($1, 'administrador')`,
        [u],
      );
      expect(r.error?.message).toMatch(/permission denied/);
    });
  });

  it('los claims manipulados del JWT no conceden permisos', async () => {
    await enTransaccion(async (c) => {
      const u = await crearUsuario(c);
      const falso = {
        rol: 'authenticated' as const,
        sub: u,
        aal: 'aal2' as const,
        extra: {
          rol: 'administrador',
          app_metadata: { rol: 'administrador' },
          user_role: 'administrador',
        },
      };
      const r = await como(c, falso, `select * from api.bandeja_moderacion()`);
      expect(r.error?.message).toMatch(PERMISO_DENEGADO);
    });
  });

  it('anon y authenticated no heredan privilegios de service_role ni de postgres', async () => {
    // En Supabase los clientes no ejecutan SQL libre (solo REST/RPC); lo relevante es que los
    // roles de la web no sean miembros de roles privilegiados.
    await enTransaccion(async (c) => {
      const [fila] = await admin<Record<string, boolean>>(
        c,
        `select pg_has_role('anon', 'service_role', 'member') as anon_servicio,
                pg_has_role('authenticated', 'service_role', 'member') as auth_servicio,
                pg_has_role('anon', 'postgres', 'member') as anon_postgres,
                pg_has_role('authenticated', 'postgres', 'member') as auth_postgres,
                (select rolbypassrls from pg_roles where rolname = 'authenticated') as auth_bypass,
                (select rolbypassrls from pg_roles where rolname = 'anon') as anon_bypass`,
      );
      expect(Object.values(fila!).every((v) => v === false)).toBe(true);
    });
  });

  it('las funciones SECURITY DEFINER fijan search_path vacío', async () => {
    await enTransaccion(async (c) => {
      const inseguras = await admin(
        c,
        `select p.oid::regprocedure::text as funcion from pg_proc p
         where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace) and p.prosecdef
           and not coalesce(p.proconfig, '{}') @> array['search_path=""']`,
      );
      expect(inseguras).toEqual([]);
    });
  });

  it('ninguna función de gsb/api es ejecutable por PUBLIC', async () => {
    await enTransaccion(async (c) => {
      const publicas = await admin(
        c,
        `select p.oid::regprocedure::text as funcion from pg_proc p
         where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
           and has_function_privilege('public', p.oid, 'execute')`,
      );
      expect(publicas).toEqual([]);
    });
  });
});

describe('revocación efectiva de permisos', () => {
  it('surte efecto inmediato aunque el JWT siga siendo válido', async () => {
    await enTransaccion(async (c) => {
      const adm = await crearMiembro(c, 'administrador');
      const mod = await crearMiembro(c, 'moderador');
      await registrarIncidencia(c);

      expect(
        (await como(c, moderador(mod), `select * from api.bandeja_moderacion()`)).error,
      ).toBeNull();
      expect(
        (await como(c, moderador(mod), `select id from gsb.incidencias`)).filas.length,
      ).toBeGreaterThan(0);

      expect((await como(c, moderador(adm), `select api.revocar_rol($1)`, [mod])).error).toBeNull();

      // Mismo token (mismos claims) tras la revocación:
      const tras = await como(c, moderador(mod), `select * from api.bandeja_moderacion()`);
      expect(tras.error?.message).toMatch(/reservada/);
      expect((await como(c, moderador(mod), `select id from gsb.incidencias`)).filas).toHaveLength(
        0,
      );
      const almacenamiento = await como(c, moderador(mod), `select * from storage.objects`);
      expect(almacenamiento.filas).toHaveLength(0);
    });
  });

  it('un administrador revocado pierde también los permisos de administración', async () => {
    await enTransaccion(async (c) => {
      const adm1 = await crearMiembro(c, 'administrador');
      const adm2 = await crearMiembro(c, 'administrador');
      expect(
        (await como(c, moderador(adm1), `select api.revocar_rol($1)`, [adm2])).error,
      ).toBeNull();
      const u = await crearUsuario(c);
      const r = await como(c, moderador(adm2), `select api.asignar_rol($1, 'moderador')`, [u]);
      expect(r.error?.message).toMatch(/reservada a administradores/);
    });
  });
});
