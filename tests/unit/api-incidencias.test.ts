import { describe, expect, it, vi } from 'vitest';
import {
  ErrorDatos,
  llamarRpc,
  obtenerIncidencia,
  obtenerIncidenciasPublicas,
  urlFotoPublica,
  validarDetalle,
  validarIncidencia,
} from '@/lib/incidencias/api';
import { detallePrueba, filaPrueba, listaPrueba } from '../datos-prueba/incidencias';

const CONEXION = {
  url: 'https://datos-prueba.invalid',
  claveAnonima: 'clave-publica-de-prueba',
  configurada: true,
};
const SIN_CONEXION = { url: '', claveAnonima: '', configurada: false };

const respuesta = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

describe('validación de incidencias recibidas', () => {
  it('acepta una incidencia correcta', () => {
    const inc = validarIncidencia(filaPrueba(1));
    expect(inc).toMatchObject({ codigo: 'GSB-2026-000001', estado: 'documentada' });
  });

  it.each([
    ['código con otro formato', { codigo_publico: 'XYZ-1' }],
    ['estado no público', { estado: 'pendiente_revision' }],
    ['estado rechazada', { estado: 'rechazada' }],
    ['coordenadas fuera del municipio', { lat: 40.4168, lng: -3.7038 }],
    ['latitud no numérica', { lat: 'abc' }],
    ['sin título', { titulo: '' }],
  ])('descarta: %s', (_, cambios) => {
    expect(validarIncidencia(filaPrueba(1, cambios))).toBeNull();
  });

  it('descarta perfiles y categorías con formato desconocido', () => {
    const inc = validarIncidencia(
      filaPrueba(1, {
        perfiles_afectados: ['movilidad_reducida', 'inventado'],
        categorias: ['otras', '<script>'],
      }),
    );
    expect(inc?.perfiles).toEqual(['movilidad_reducida']);
    expect(inc?.categorias).toEqual(['otras']);
  });

  it('acepta coordenadas enviadas como texto numérico (tipo numeric de PostgreSQL)', () => {
    expect(validarIncidencia(filaPrueba(1, { lat: '40.67', lng: '-4.09' }))?.lat).toBe(40.67);
  });
});

describe('fotos públicas', () => {
  it('construye la URL del bucket público', () => {
    expect(urlFotoPublica('prueba/foto_1.jpg', CONEXION)).toBe(
      'https://datos-prueba.invalid/storage/v1/object/public/fotos-publicas/prueba/foto_1.jpg',
    );
  });
  it('sin conexión configurada no hay URL de foto', () => {
    expect(urlFotoPublica('prueba/foto_1.jpg', SIN_CONEXION)).toBeNull();
  });
  it.each([
    '../secreto.jpg',
    'a/../b.jpg',
    '/absoluta.jpg',
    'https://otro.example/x.jpg',
    'a//b.jpg',
    'con espacio.jpg',
    'a/b.jpg?x=1',
  ])('rechaza rutas peligrosas: %s', (ruta) => expect(urlFotoPublica(ruta, CONEXION)).toBeNull());
  it('la ficha descarta las fotos con rutas no válidas', () => {
    const d = validarDetalle(detallePrueba(7), CONEXION);
    expect(d?.fotos).toHaveLength(2);
    expect(
      d?.fotos.every((f) =>
        f.url.startsWith(`${CONEXION.url}/storage/v1/object/public/fotos-publicas/`),
      ),
    ).toBe(true);
  });
  it('solo las actuaciones del Ayuntamiento pueden figurar como acreditadas', () => {
    const base = detallePrueba(7);
    const d = validarDetalle(
      {
        ...base,
        actuaciones: [
          { autor: 'vxg', descripcion: 'PRUEBA', fecha: '2026-11-05', acreditada: true },
        ],
      },
      CONEXION,
    );
    expect(d?.actuaciones[0]?.acreditada).toBe(false);
  });
});

describe('llamadas a la API', () => {
  it('sin conexión configurada no hace peticiones', async () => {
    const f = vi.fn();
    await expect(llamarRpc('incidencias_publicas', {}, SIN_CONEXION, f)).rejects.toMatchObject({
      tipo: 'sin-configurar',
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('usa el esquema api, la clave pública y no envía cookies', async () => {
    const f = vi.fn().mockResolvedValue(respuesta([]));
    await llamarRpc('incidencias_publicas', { p_limite: 200 }, CONEXION, f);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://datos-prueba.invalid/rest/v1/rpc/incidencias_publicas');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(init.headers['Content-Profile']).toBe('api');
    expect(init.headers.apikey).toBe('clave-publica-de-prueba');
  });

  it('rechaza nombres de función no válidos', async () => {
    await expect(llamarRpc('x; drop', {}, CONEXION, vi.fn())).rejects.toThrow();
  });

  it('convierte los errores HTTP y de red en mensajes para el público', async () => {
    await expect(
      llamarRpc(
        'incidencias_publicas',
        {},
        CONEXION,
        vi.fn().mockResolvedValue(respuesta({}, 500)),
      ),
    ).rejects.toBeInstanceOf(ErrorDatos);
    await expect(
      llamarRpc(
        'incidencias_publicas',
        {},
        CONEXION,
        vi.fn().mockRejectedValue(new TypeError('x')),
      ),
    ).rejects.toMatchObject({ tipo: 'red' });
  });

  it('pagina de 200 en 200 y elimina duplicados', async () => {
    const todas = listaPrueba(250);
    const f = vi.fn().mockImplementation(async (_: string, init: RequestInit) => {
      const { p_desplazamiento } = JSON.parse(init.body as string);
      return respuesta([
        ...todas.slice(p_desplazamiento, p_desplazamiento + 200),
        ...(p_desplazamiento ? [todas[0]] : []),
      ]);
    });
    const r = await obtenerIncidenciasPublicas(CONEXION, f);
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.incidencias).toHaveLength(250);
    expect(r.descartadas).toBe(1);
    expect(r.truncado).toBe(false);
  });

  it('una respuesta que no es una lista se trata como error', async () => {
    await expect(
      obtenerIncidenciasPublicas(CONEXION, vi.fn().mockResolvedValue(respuesta({ a: 1 }))),
    ).rejects.toBeInstanceOf(ErrorDatos);
  });

  it('la ficha no consulta la API con un código mal formado', async () => {
    const f = vi.fn();
    expect(await obtenerIncidencia('GSB-1; select', CONEXION, f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('la ficha normaliza el código y devuelve null si no existe', async () => {
    const f = vi.fn().mockResolvedValue(respuesta(null));
    expect(await obtenerIncidencia(' gsb-2026-000001 ', CONEXION, f)).toBeNull();
    expect(JSON.parse(f.mock.calls[0]![1].body)).toEqual({ p_codigo: 'GSB-2026-000001' });
  });
});
