import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consultarRecuperacion,
  correoValido,
  solicitarRecuperacion,
  testigoDelFragmento,
} from '@/lib/seguimiento/recuperacion';

const TESTIGO = 'c'.repeat(64);
const opciones = (fetchFn: typeof fetch) => ({
  configurada: true,
  url: 'https://prueba.invalid',
  fetchFn,
});

describe('interruptor de la recuperación (GSB-219)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('está desactivado salvo con NEXT_PUBLIC_GSB_RECUPERACION=activada', async () => {
    for (const valor of ['', 'si', 'true', 'activado']) {
      vi.stubEnv('NEXT_PUBLIC_GSB_RECUPERACION', valor);
      vi.resetModules();
      expect((await import('@/config/seguimiento')).recuperacionActivada).toBe(false);
    }
    vi.stubEnv('NEXT_PUBLIC_GSB_RECUPERACION', 'activada');
    vi.resetModules();
    expect((await import('@/config/seguimiento')).recuperacionActivada).toBe(true);
  });

  it('la publicación solo la activa con la variable del repositorio (vacía por defecto)', () => {
    const despliegue = readFileSync('.github/workflows/deploy.yml', 'utf8');
    expect(despliegue).toContain(
      "NEXT_PUBLIC_GSB_RECUPERACION: ${{ vars.GSB_RECUPERACION || '' }}",
    );
  });
});

describe('cliente de la recuperación', () => {
  it('valida el correo y lee el testigo solo del fragmento', () => {
    expect(correoValido(' a@b.es ')).toBe(true);
    expect(correoValido('a@b')).toBe(false);
    expect(testigoDelFragmento(`#t=${TESTIGO}`)).toBe(TESTIGO);
    expect(testigoDelFragmento('#t=XYZ')).toBeNull();
    expect(testigoDelFragmento('')).toBeNull();
  });

  it('no llama al servidor con un correo mal escrito', async () => {
    const f = vi.fn();
    await expect(solicitarRecuperacion('mal', '', opciones(f))).rejects.toThrow(/correo válida/);
    expect(f).not.toHaveBeenCalled();
  });

  it('envía el testigo en el cuerpo, sin credenciales ni Referer', async () => {
    const f = vi.fn(async () =>
      Response.json({
        incidencias: [
          {
            codigo_publico: 'GSB-2026-000042',
            estado: 'publicada',
            recibida_en: '2026-12-05T10:00:00Z',
            actualizada_en: '2026-12-05T10:00:00Z',
            visible_en_el_mapa: true,
            codigo_seguimiento: 'NO-DEBE-PASAR',
          },
        ],
      }),
    );
    const lista = await consultarRecuperacion(TESTIGO, opciones(f as unknown as typeof fetch));
    expect(lista).toEqual([
      {
        codigoPublico: 'GSB-2026-000042',
        estado: 'publicada',
        recibidaEn: '2026-12-05T10:00:00Z',
        actualizadaEn: '2026-12-05T10:00:00Z',
        visibleEnElMapa: true,
      },
    ]);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://prueba.invalid/recuperar-incidencias');
    expect(url).not.toContain(TESTIGO);
    expect(JSON.parse(String(init.body))).toEqual({ accion: 'consultar', testigo: TESTIGO });
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
  });

  it('traduce 404, 429 y 503 a mensajes claros', async () => {
    const con = (status: number) =>
      opciones((async () => Response.json({}, { status })) as unknown as typeof fetch);
    await expect(consultarRecuperacion(TESTIGO, con(404))).rejects.toThrow(/caducado/);
    await expect(solicitarRecuperacion('a@b.es', '', con(429))).rejects.toThrow(/demasiadas/);
    await expect(solicitarRecuperacion('a@b.es', '', con(503))).rejects.toThrow(
      /no está disponible/,
    );
  });
});
