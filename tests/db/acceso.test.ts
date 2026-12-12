import { describe, expect, it } from 'vitest';
import {
  ANON,
  PERMISO_DENEGADO,
  admin,
  como,
  crearMiembro,
  crearUsuario,
  enTransaccion,
  moderador,
  publicar,
  registrarIncidencia,
} from './utilidades';

const TABLAS_GSB = [
  'configuracion',
  'miembros_equipo',
  'auditoria',
  'categorias',
  'contadores_codigo',
  'incidencias',
  'incidencia_categorias',
  'contactos',
  'fotos',
  'actuaciones',
  'comprobaciones',
  'historial_estados',
  'intentos_seguimiento',
  'envios_recientes',
  'fotos_rechazo_cierre',
  'copias_clave_publica', // GSB-139
  'recuperaciones', // GSB-219
  'solicitudes_recuperacion', // GSB-219
];

const FUNCIONES_EQUIPO = [
  `api.bandeja_moderacion()`,
  `api.cambiar_estado(gen_random_uuid(), 'publicada', 'intento')`,
  `api.moderar_foto(gen_random_uuid(), 'aprobada', 'texto')`,
  `api.registrar_actuacion(gen_random_uuid(), 'vxg', 'descripción', current_date)`,
  `api.registrar_comprobacion(gen_random_uuid(), 'resuelta', 'visita_presencial', current_date)`,
  `api.ver_contacto(gen_random_uuid())`,
  `api.verificar_historial(gen_random_uuid())`,
  `api.asignar_rol(gen_random_uuid(), 'administrador')`,
  `api.revocar_rol(gen_random_uuid())`,
  `api.actualizar_configuracion('max_fotos_por_tipo', '100')`,
  `api.fotos_moderacion(gen_random_uuid())`,
  `api.marcar_sin_foto(gen_random_uuid(), 'motivo')`,
];

describe('RLS activado en todas las tablas', () => {
  it('ninguna tabla de gsb carece de RLS', async () => {
    await enTransaccion(async (c) => {
      const sinRls = await admin(
        c,
        `select relname from pg_class where relnamespace = 'gsb'::regnamespace
         and relkind = 'r' and not relrowsecurity`,
      );
      expect(sinRls).toEqual([]);
      const total = await admin<{ n: number }>(
        c,
        `select count(*)::int as n from pg_class where relnamespace = 'gsb'::regnamespace and relkind = 'r'`,
      );
      expect(total[0]!.n).toBe(TABLAS_GSB.length);
    });
  });

  it('anon y authenticated no tienen privilegios de escritura sobre ninguna tabla de gsb', async () => {
    await enTransaccion(async (c) => {
      const escritura = await admin(
        c,
        `select table_name, grantee, privilege_type from information_schema.role_table_grants
         where table_schema = 'gsb' and grantee in ('anon', 'authenticated', 'public')
           and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')`,
      );
      expect(escritura).toEqual([]);
    });
  });
});

describe('acceso anónimo', () => {
  it.each(TABLAS_GSB)('no puede leer gsb.%s', async (tabla) => {
    await enTransaccion(async (c) => {
      const r = await como(c, ANON, `select * from gsb.${tabla} limit 1`);
      expect(r.error?.message).toMatch(/permission denied/);
    });
  });

  it.each(FUNCIONES_EQUIPO)('no puede ejecutar %s', async (llamada) => {
    await enTransaccion(async (c) => {
      const r = await como(c, ANON, `select ${llamada}`);
      expect(r.error?.message).toMatch(/permission denied/);
    });
  });

  it('no puede registrar incidencias directamente (solo el servidor)', async () => {
    await enTransaccion(async (c) => {
      const r = await como(
        c,
        ANON,
        `select gsb.registrar_incidencia('PRUEBA título', 'PRUEBA descripción', 40.67, -4.09, '{otras}')`,
      );
      expect(r.error?.message).toMatch(/permission denied/);
    });
  });

  it('solo ve incidencias en estado público y sin datos sensibles', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const pendiente = await registrarIncidencia(c, { contacto: true });
      const publica = await registrarIncidencia(c, { contacto: true });
      await publicar(c, publica.incidencia_id, mod);

      const r = await como<Record<string, unknown>>(
        c,
        ANON,
        `select * from api.incidencias_publicas()`,
      );
      expect(r.error).toBeNull();
      const codigos = r.filas.map((f) => f.codigo_publico);
      expect(codigos).toContain(publica.codigo_publico);
      expect(codigos).not.toContain(pendiente.codigo_publico);

      const texto = JSON.stringify(r.filas);
      for (const prohibido of [
        'ejemplo.invalid',
        'Persona de prueba',
        'hash',
        'nota_interna',
        mod,
      ]) {
        expect(texto).not.toContain(prohibido);
      }
      expect(Object.keys(r.filas[0]!)).not.toContain('id');

      const detalle = await como<{ d: unknown }>(
        c,
        ANON,
        `select api.incidencia_publica($1) as d`,
        [publica.codigo_publico],
      );
      const textoDetalle = JSON.stringify(detalle.filas[0]!.d);
      expect(textoDetalle).toContain(publica.codigo_publico);
      for (const prohibido of ['ejemplo.invalid', mod, 'cuarentena', 'Validada en prueba']) {
        expect(textoDetalle).not.toContain(prohibido);
      }

      const oculto = await como<{ d: unknown }>(c, ANON, `select api.incidencia_publica($1) as d`, [
        pendiente.codigo_publico,
      ]);
      expect(oculto.filas[0]!.d).toBeNull();
    });
  });

  it('la paginación pública está limitada a 200 resultados por consulta', async () => {
    await enTransaccion(async (c) => {
      const def = await admin<{ d: string }>(
        c,
        `select pg_get_functiondef('api.incidencias_publicas(text, text, integer, integer)'::regprocedure) as d`,
      );
      expect(def[0]!.d).toMatch(/least\(greatest\(coalesce\(p_limite, 100\), 1\), 200\)/);
    });
  });

  it('puede consultar el catálogo de 15 categorías', async () => {
    await enTransaccion(async (c) => {
      const r = await como<{ slug: string }>(c, ANON, `select * from api.categorias()`);
      expect(r.error).toBeNull();
      expect(r.filas).toHaveLength(15);
      expect(r.filas.map((f) => f.slug)).toEqual(
        expect.arrayContaining(['barreras-visuales', 'barreras-auditivas', 'barreras-cognitivas']),
      );
    });
  });
});

describe('usuario autenticado sin rol', () => {
  it.each(FUNCIONES_EQUIPO)('no puede ejecutar %s', async (llamada) => {
    await enTransaccion(async (c) => {
      const u = await crearUsuario(c);
      const r = await como(c, moderador(u), `select ${llamada}`);
      expect(r.error?.message).toMatch(PERMISO_DENEGADO);
    });
  });

  it('las lecturas directas de gsb devuelven 0 filas o se deniegan', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');
      const inc = await registrarIncidencia(c, { contacto: true });
      await publicar(c, inc.incidencia_id, mod);
      const u = await crearUsuario(c);
      for (const tabla of [
        'incidencias',
        'fotos',
        'historial_estados',
        'auditoria',
        'miembros_equipo',
      ]) {
        const cols = tabla === 'incidencias' ? 'id' : '*';
        const r = await como(c, moderador(u), `select ${cols} from gsb.${tabla}`);
        expect(r.error, tabla).toBeNull();
        expect(r.filas, tabla).toHaveLength(0);
      }
      const contactos = await como(c, moderador(u), `select * from gsb.contactos`);
      expect(contactos.error?.message).toMatch(/permission denied/);
    });
  });
});

describe('usuarios del equipo sin MFA (aal1)', () => {
  it.each(['moderador', 'administrador'] as const)(
    'un %s sin MFA no puede operar ni leer',
    async (rol) => {
      await enTransaccion(async (c) => {
        const miembro = await crearMiembro(c, rol);
        await registrarIncidencia(c);
        const sinMfa = moderador(miembro, 'aal1');

        const soloAdmin = ['api.asignar_rol', 'api.revocar_rol', 'api.actualizar_configuracion'];
        for (const llamada of FUNCIONES_EQUIPO) {
          const r = await como(c, sinMfa, `select ${llamada}`);
          // Toda llamada se deniega; si el rol bastaría con MFA, el motivo es la falta de MFA.
          const esperado =
            rol === 'moderador' && soloAdmin.some((f) => llamada.startsWith(f))
              ? /reservada a administradores/
              : /multifactor/;
          expect(r.error?.message, llamada).toMatch(esperado);
        }
        const lectura = await como(c, sinMfa, `select id from gsb.incidencias`);
        expect(lectura.filas).toHaveLength(0);

        const perfil = await como<{ rol: string; mfa_verificado: boolean }>(
          c,
          sinMfa,
          `select * from api.mi_perfil()`,
        );
        expect(perfil.filas[0]).toEqual({ rol, mfa_verificado: false });
      });
    },
  );
});
