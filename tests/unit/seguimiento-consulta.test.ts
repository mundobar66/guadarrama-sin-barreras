import { describe, expect, it, vi } from 'vitest';
import {
  consultarSeguimiento,
  ErrorSeguimiento,
  ESTADOS_SEGUIMIENTO,
  INFO_SEGUIMIENTO,
  interpretarRespuesta,
  normalizarCodigo,
} from '@/lib/seguimiento/consulta';
import { readFileSync } from 'node:fs';

// Código FICTICIO de prueba (formato válido, no corresponde a ninguna incidencia real).
const CODIGO = '01HZZZPRUEBA0000000000000Z'.replace('U', 'V');
const CONEXION = {
  url: 'https://datos-prueba.invalid',
  claveAnonima: 'sb_publishable_prueba',
  configurada: true,
};
const FILA = {
  codigo_publico: 'GSB-2026-000042',
  estado: 'pendiente_revision',
  recibida_en: '2026-12-05T10:00:00Z',
  actualizada_en: '2026-12-05T10:00:00Z',
  visible_en_el_mapa: false,
};
const respuesta = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

describe('normalizarCodigo (igual que gsb.normalizar_codigo_seguimiento)', () => {
  it('acepta 26 caracteres Crockford y quita separadores, espacios y minúsculas', () => {
    expect(normalizarCodigo(CODIGO)).toBe(CODIGO);
    expect(normalizarCodigo(` ${CODIGO.slice(0, 13).toLowerCase()}-${CODIGO.slice(13)} `)).toBe(
      CODIGO,
    );
  });
  it('convierte O→0 e I, L→1 como el servidor', () => {
    const conLetras = CODIGO.replace(/0/g, 'O').replace(/1/g, 'l');
    expect(normalizarCodigo(conLetras)).toBe(CODIGO);
  });
  it('rechaza longitudes incorrectas y la U (no existe en Crockford)', () => {
    expect(normalizarCodigo(CODIGO.slice(1))).toBeNull();
    expect(normalizarCodigo(CODIGO + '0')).toBeNull();
    expect(normalizarCodigo('U'.repeat(26))).toBeNull();
    expect(normalizarCodigo('')).toBeNull();
  });
  it('mismo patrón que la migración', () => {
    const sql = readFileSync('supabase/migrations/20261203100100_incidencias.sql', 'utf8');
    expect(sql).toContain("'^[0-9A-HJKMNP-TV-Z]{26}$'");
    expect(sql).toContain("'OIL', '011'");
  });
});

describe('consultarSeguimiento', () => {
  it('formato inválido: no hace ninguna petición (no gasta intentos)', async () => {
    const f = vi.fn();
    await expect(consultarSeguimiento('abc', CONEXION, f)).rejects.toMatchObject({
      tipo: 'formato',
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('el código va SOLO en el cuerpo de un POST: nunca en la URL, sin credenciales ni Referer', async () => {
    const f = vi.fn().mockResolvedValue(respuesta([FILA]));
    await consultarSeguimiento(CODIGO.toLowerCase(), CONEXION, f);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://datos-prueba.invalid/rest/v1/rpc/consultar_seguimiento');
    expect(String(url)).not.toContain(CODIGO);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ p_codigo: CODIGO });
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(init.cache).toBe('no-store');
    expect(JSON.stringify(init.headers)).not.toContain(CODIGO);
  });

  it('encontrada: devuelve solo los cinco campos previstos', async () => {
    const extra = { ...FILA, contacto_email: 'persona@ejemplo.invalid', descripcion: 'x' };
    const f = vi.fn().mockResolvedValue(respuesta([extra]));
    const r = await consultarSeguimiento(CODIGO, CONEXION, f);
    expect(r).toEqual({
      tipo: 'encontrada',
      datos: {
        codigoPublico: 'GSB-2026-000042',
        estado: 'pendiente_revision',
        recibidaEn: FILA.recibida_en,
        actualizadaEn: FILA.actualizada_en,
        visibleEnElMapa: false,
      },
    });
    expect(JSON.stringify(r)).not.toContain('ejemplo.invalid');
  });

  it('no encontrada: lista vacía', async () => {
    const f = vi.fn().mockResolvedValue(respuesta([]));
    expect(await consultarSeguimiento(CODIGO, CONEXION, f)).toEqual({ tipo: 'no-encontrada' });
  });

  it('GS429 del servidor (PostgREST lo devuelve como 400): mensaje de límite', async () => {
    const f = vi
      .fn()
      .mockResolvedValue(respuesta({ code: 'GS429', message: 'Demasiados intentos.' }, 400));
    await expect(consultarSeguimiento(CODIGO, CONEXION, f)).rejects.toMatchObject({
      tipo: 'limite',
    });
  });

  it('otros errores: mensaje genérico, sin detalles técnicos del servidor', async () => {
    const f = vi
      .fn()
      .mockResolvedValue(respuesta({ code: 'XX000', message: 'detalle interno secreto' }, 500));
    const e = await consultarSeguimiento(CODIGO, CONEXION, f).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorSeguimiento);
    expect((e as Error).message).not.toMatch(/secreto|XX000|500/);
  });

  it('error de red y sin configurar', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(consultarSeguimiento(CODIGO, CONEXION, f)).rejects.toMatchObject({ tipo: 'red' });
    await expect(
      consultarSeguimiento(CODIGO, { ...CONEXION, configurada: false }, f),
    ).rejects.toMatchObject({ tipo: 'sin-configurar' });
  });
});

describe('interpretarRespuesta', () => {
  it.each([
    ['no es lista', { a: 1 }],
    ['dos filas', [FILA, FILA]],
    ['código público mal formado', [{ ...FILA, codigo_publico: '<script>' }]],
    ['estado desconocido', [{ ...FILA, estado: 'borrada' }]],
    ['fecha no válida', [{ ...FILA, recibida_en: 'ayer' }]],
    ['visibilidad no booleana', [{ ...FILA, visible_en_el_mapa: 'sí' }]],
  ])('rechaza respuestas no válidas: %s', (_n, cuerpo) => {
    expect(() => interpretarRespuesta(cuerpo)).toThrow(ErrorSeguimiento);
  });

  it('todos los estados de gsb.estado_incidencia tienen nombre y explicación', () => {
    const sql = readFileSync('supabase/migrations/20261203100000_fundamentos.sql', 'utf8');
    const bloque = sql.slice(sql.indexOf('create type gsb.estado_incidencia'));
    const enumSql = [...bloque.slice(0, bloque.indexOf(');')).matchAll(/'([a-z_]+)'/g)].map(
      (m) => m[1],
    );
    expect([...ESTADOS_SEGUIMIENTO].sort()).toEqual([...enumSql].sort());
    for (const e of ESTADOS_SEGUIMIENTO) {
      expect(INFO_SEGUIMIENTO[e].nombre.length).toBeGreaterThan(3);
      expect(INFO_SEGUIMIENTO[e].explicacion.length).toBeGreaterThan(10);
    }
  });
});
