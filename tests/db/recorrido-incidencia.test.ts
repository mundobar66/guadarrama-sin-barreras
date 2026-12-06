/**
 * GSB-182 · Recorrido completo de una incidencia, en el mismo orden que en producción:
 *   1-2 envío por el puente del servidor (lo que hace la Edge Function enviar-incidencia)
 *   3-4 foto registrada en la cuarentena privada
 *   5   entrada en la bandeja de moderación (y NADA público mientras está pendiente)
 *   6   foto procesada y aprobada, incidencia publicada por un moderador
 *   7-8 aparece en el listado público (el mismo que pinta el mapa) y en su ficha, con las
 *       coordenadas EXACTAS que se enviaron.
 * Base de datos LOCAL de pruebas; datos sintéticos «PRUEBA»; la transacción se deshace al final.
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
  type IncidenciaCreada,
} from './utilidades';

// Coordenadas sintéticas dentro del término (6 decimales, como las redondea el servidor).
const LAT = 40.672345;
const LNG = -4.088765;

type FilaPublica = { codigo_publico: string; lat: string; lng: string; estado: string };

describe('recorrido completo de una incidencia (GSB-182)', () => {
  it('envío → cuarentena → moderación → publicación, con las coordenadas exactas', async () => {
    await enTransaccion(async (c) => {
      const mod = await crearMiembro(c, 'moderador');

      // 1-2. Envío y registro (puente del servidor, solo service_role).
      const envio = await como<IncidenciaCreada>(
        c,
        SERVICIO,
        `select * from api.servidor_registrar_incidencia(
           p_cliente => '203.0.113.77', p_titulo => 'PRUEBA recorrido completo',
           p_descripcion => 'PRUEBA: incidencia sintética para el recorrido completo',
           p_lat => $1, p_lng => $2, p_categorias => '{aceras-pavimentos}',
           p_referencia_lugar => 'PRUEBA referencia textual')`,
        [LAT, LNG],
      );
      expect(envio.error).toBeNull();
      const inc = envio.filas[0]!;
      expect(inc.codigo_publico).toMatch(/^GSB-\d{4}-\d{6}$/);
      const [guardada] = await admin<{ lat: string; lng: string; estado: string; ref: string }>(
        c,
        `select lat, lng, estado::text, referencia_lugar as ref from gsb.incidencias where id = $1`,
        [inc.incidencia_id],
      );
      expect(guardada).toEqual({
        lat: LAT.toFixed(6),
        lng: LNG.toFixed(6),
        estado: 'pendiente_revision',
        ref: 'PRUEBA referencia textual',
      });

      // 3-4. Foto en la cuarentena privada.
      const ruta = `${inc.incidencia_id}/foto-1.jpg`;
      const foto = (
        await como<{ id: string }>(
          c,
          SERVICIO,
          `select api.servidor_registrar_foto($1, $2) as id`,
          [inc.incidencia_id, ruta],
        )
      ).filas[0]!.id;
      expect(
        await admin(c, `select public from storage.buckets where id = 'fotos-cuarentena'`),
      ).toEqual([{ public: false }]);
      expect(
        await admin(
          c,
          `select estado_moderacion::text as e, ruta_publica from gsb.fotos where id = $1`,
          [foto],
        ),
      ).toEqual([{ e: 'pendiente', ruta_publica: null }]);

      // 5. Bandeja de moderación (equipo con MFA) con las mismas coordenadas…
      const bandeja = await como<{
        id: string;
        lat: string;
        lng: string;
        fotos_pendientes: number;
      }>(c, moderador(mod), `select id, lat, lng, fotos_pendientes from api.bandeja_moderacion()`);
      expect(bandeja.error).toBeNull();
      expect(bandeja.filas.find((f) => f.id === inc.incidencia_id)).toEqual({
        id: inc.incidencia_id,
        lat: LAT.toFixed(6),
        lng: LNG.toFixed(6),
        fotos_pendientes: 1,
      });
      // …y NADA público mientras está pendiente (deliberado: se modera antes de publicar).
      const antes = await como<FilaPublica>(
        c,
        ANON,
        `select * from api.incidencias_publicas(p_limite => 200)`,
      );
      expect(antes.filas.map((f) => f.codigo_publico)).not.toContain(inc.codigo_publico);
      const fichaAntes = await como<{ d: unknown }>(
        c,
        ANON,
        `select api.incidencia_publica($1) as d`,
        [inc.codigo_publico],
      );
      expect(fichaAntes.filas[0]?.d ?? null).toBeNull();

      // 6. Moderación: foto procesada y aprobada; incidencia publicada.
      expect(
        (await como(c, SERVICIO, `select api.servidor_marcar_foto_procesada($1, $2)`, [foto, ruta]))
          .error,
      ).toBeNull();
      expect(
        (
          await como(c, moderador(mod), `select api.moderar_foto($1, 'aprobada', $2)`, [
            foto,
            'PRUEBA: acera sin rebaje',
          ])
        ).error,
      ).toBeNull();
      expect(
        (
          await como(c, moderador(mod), `select api.cambiar_estado($1, 'publicada', $2)`, [
            inc.incidencia_id,
            'PRUEBA validada',
          ])
        ).error,
      ).toBeNull();

      // 7-8. Listado público (el mapa y la lista usan esta misma función) y ficha.
      const despues = await como<FilaPublica>(
        c,
        ANON,
        `select codigo_publico, lat, lng, estado from api.incidencias_publicas(p_limite => 200)`,
      );
      expect(despues.filas.find((f) => f.codigo_publico === inc.codigo_publico)).toEqual({
        codigo_publico: inc.codigo_publico,
        lat: LAT.toFixed(6),
        lng: LNG.toFixed(6),
        estado: 'publicada',
      });
      const ficha = await como<{ d: { lat: number; lng: number; fotos: unknown[] } }>(
        c,
        ANON,
        `select api.incidencia_publica($1) as d`,
        [inc.codigo_publico],
      );
      expect(Number(ficha.filas[0]!.d.lat)).toBe(LAT);
      expect(Number(ficha.filas[0]!.d.lng)).toBe(LNG);
      expect(ficha.filas[0]!.d.fotos).toHaveLength(1);
    });
  });
});
