/**
 * Recuperación de incidencias por correo (GSB-219, migración 20261212100000).
 * Datos sintéticos marcados como PRUEBA; cada prueba se deshace al terminar.
 */
import { describe, expect, it } from 'vitest';
import {
  ANON,
  SERVICIO,
  admin,
  como,
  crearMiembro,
  enTransaccion,
  moderador,
  registrarIncidencia,
  type Cliente,
} from './utilidades';

const CORREO = 'contacto.prueba@ejemplo.invalid';

async function solicitar(c: Cliente, email: string, cliente = '203.0.113.7') {
  return como<{ t: string | null }>(
    c,
    SERVICIO,
    `select api.servidor_solicitar_recuperacion($1, $2) as t`,
    [email, cliente],
  );
}

async function consultar(c: Cliente, testigo: string, cliente = '203.0.113.7') {
  return como<{ codigo_publico: string; estado: string; visible_en_el_mapa: boolean }>(
    c,
    SERVICIO,
    `select * from api.servidor_consultar_recuperacion($1, $2)`,
    [testigo, cliente],
  );
}

describe('recuperación por correo', () => {
  it('solo el servidor puede usar las funciones y nadie lee las tablas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'administrador');
      for (const quien of [ANON, moderador(mod)]) {
        expect(
          (await como(c, quien, `select api.servidor_solicitar_recuperacion('a@b.es', 'x')`)).error
            ?.message,
        ).toMatch(/permission denied/);
        expect(
          (await como(c, quien, `select * from api.servidor_consultar_recuperacion('00', 'x')`))
            .error?.message,
        ).toMatch(/permission denied/);
        for (const tabla of ['gsb.recuperaciones', 'gsb.solicitudes_recuperacion']) {
          expect((await como(c, quien, `select * from ${tabla}`)).error?.message).toMatch(
            /permission denied/,
          );
        }
      }
    });
  });

  it('un correo con varias incidencias recibe un enlace que las muestra todas, sin códigos privados', async () => {
    await enTransaccion(async (c) => {
      const a = await registrarIncidencia(c, { contacto: true });
      const b = await registrarIncidencia(c, { contacto: true });
      await registrarIncidencia(c, { contacto: false });
      // Mayúsculas y espacios no impiden reconocer el correo.
      const r = await solicitar(c, `  ${CORREO.toUpperCase()} `);
      expect(r.error).toBeNull();
      const testigo = r.filas[0]!.t!;
      expect(testigo).toMatch(/^[0-9a-f]{64}$/);

      const lista = await consultar(c, testigo);
      expect(lista.error).toBeNull();
      expect(lista.filas.map((f) => f.codigo_publico).sort()).toEqual(
        [a.codigo_publico, b.codigo_publico].sort(),
      );
      const texto = JSON.stringify(lista.filas);
      expect(texto).not.toContain(a.codigo_seguimiento);
      expect(texto).not.toContain(CORREO);
      expect(Object.keys(lista.filas[0]!).sort()).toEqual([
        'actualizada_en',
        'codigo_publico',
        'estado',
        'recibida_en',
        'visible_en_el_mapa',
      ]);
    });
  });

  it('no guarda el testigo ni el correo en claro', async () => {
    await enTransaccion(async (c) => {
      await registrarIncidencia(c, { contacto: true });
      const testigo = (await solicitar(c, CORREO)).filas[0]!.t!;
      const filas = await admin<{ fila: string }>(
        c,
        `select row_to_json(r)::text as fila from gsb.recuperaciones r`,
      );
      expect(filas).toHaveLength(1);
      expect(filas[0]!.fila).not.toContain(testigo);
      expect(filas[0]!.fila).not.toContain(CORREO);
      const solicitudes = await admin<{ t: string }>(
        c,
        `select string_agg(row_to_json(s)::text, '') as t from gsb.solicitudes_recuperacion s`,
      );
      expect(solicitudes[0]!.t).not.toContain(CORREO);
    });
  });

  it('un correo sin incidencias o mal escrito no recibe nada (y la respuesta no lo distingue)', async () => {
    await enTransaccion(async (c) => {
      expect((await solicitar(c, 'nadie.prueba@ejemplo.invalid')).filas[0]!.t).toBeNull();
      expect((await solicitar(c, 'no-es-un-correo')).filas[0]!.t).toBeNull();
      expect(
        (await admin<{ n: number }>(c, `select count(*)::int as n from gsb.recuperaciones`))[0]!.n,
      ).toBe(0);
    });
  });

  it('el enlace caduca y uno nuevo invalida el anterior', async () => {
    await enTransaccion(async (c) => {
      await registrarIncidencia(c, { contacto: true });
      const primero = (await solicitar(c, CORREO)).filas[0]!.t!;
      const segundo = (await solicitar(c, CORREO, '203.0.113.8')).filas[0]!.t!;
      expect((await consultar(c, primero)).filas).toHaveLength(0);
      expect((await consultar(c, segundo)).filas).toHaveLength(1);
      // Se puede volver a abrir mientras esté vigente.
      expect((await consultar(c, segundo)).filas).toHaveLength(1);
      await admin(c, `update gsb.recuperaciones set caduca_en = now() - interval '1 second'`);
      expect((await consultar(c, segundo)).filas).toHaveLength(0);
      expect((await consultar(c, 'no-hexadecimal')).error).toBeNull();
    });
  });

  it('limita por correo en silencio, y por cliente y globalmente con GS429', async () => {
    await enTransaccion(async (c) => {
      await registrarIncidencia(c, { contacto: true });
      // Por correo (3/h): la cuarta solicitud, desde otro cliente, no genera enlace ni error.
      for (let i = 0; i < 3; i++) {
        expect((await solicitar(c, CORREO, `198.18.0.${i}`)).filas[0]!.t).not.toBeNull();
      }
      const cuarta = await solicitar(c, CORREO, '198.18.0.99');
      expect(cuarta.error).toBeNull();
      expect(cuarta.filas[0]!.t).toBeNull();

      // Por cliente (5/h).
      for (let i = 0; i < 5; i++) {
        expect(
          (await solicitar(c, `otro${i}.prueba@ejemplo.invalid`, '198.18.1.1')).error,
        ).toBeNull();
      }
      expect((await solicitar(c, 'mas.prueba@ejemplo.invalid', '198.18.1.1')).error?.code).toBe(
        'GS429',
      );

      // Global (100/h).
      await admin(
        c,
        `insert into gsb.solicitudes_recuperacion (clave, tipo)
         select extensions.digest(g::text, 'sha256'), 'cliente' from generate_series(1, 100) g`,
      );
      expect((await solicitar(c, 'global.prueba@ejemplo.invalid', '198.18.2.2')).error?.code).toBe(
        'GS429',
      );
    });
  });

  it('limita las consultas con enlaces no válidos', async () => {
    await enTransaccion(async (c) => {
      for (let i = 0; i < 20; i++) {
        expect((await consultar(c, '0'.repeat(64), '198.18.3.3')).error).toBeNull();
      }
      expect((await consultar(c, '0'.repeat(64), '198.18.3.3')).error?.code).toBe('GS429');
      expect((await consultar(c, '0'.repeat(64), '198.18.3.4')).error).toBeNull();
    });
  });

  it('borra los registros de más de un día en cada solicitud', async () => {
    await enTransaccion(async (c) => {
      await admin(
        c,
        `insert into gsb.solicitudes_recuperacion (clave, tipo, creado_en)
         values (extensions.digest('viejo', 'sha256'), 'cliente', now() - interval '2 days')`,
      );
      await admin(
        c,
        `insert into gsb.recuperaciones (email_hash, token_hash, caduca_en)
         values (extensions.digest('a', 'sha256'), extensions.digest('b', 'sha256'), now() - interval '2 days')`,
      );
      await solicitar(c, 'nadie.prueba@ejemplo.invalid');
      const [r] = await admin<{ s: number; t: number }>(
        c,
        `select (select count(*)::int from gsb.solicitudes_recuperacion where creado_en < now() - interval '1 day') as s,
                (select count(*)::int from gsb.recuperaciones) as t`,
      );
      expect(r).toEqual({ s: 0, t: 0 });
    });
  });
});
