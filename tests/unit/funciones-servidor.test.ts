/**
 * Pruebas de las Edge Functions con `fetch` simulado (no se conecta a ningún servidor).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGEN = 'https://mundobar66.github.io';

// JPEG mínimo sintético: SOI, APP0 (JFIF), APP1 (EXIF con "GPS" falso), COM, DQT, SOF0, SOS + datos, EOI.
function seg(marcador: number, cuerpo: number[]): number[] {
  const largo = cuerpo.length + 2;
  return [0xff, marcador, largo >> 8, largo & 0xff, ...cuerpo];
}
const ascii = (t: string) => [...t].map((c) => c.charCodeAt(0));
const JPEG = new Uint8Array([
  0xff,
  0xd8,
  ...seg(0xe0, ascii('JFIF\0')),
  ...seg(0xe1, ascii('Exif\0\0GPS 40.6727 -4.0889 PRUEBA')),
  ...seg(0xfe, ascii('comentario PRUEBA')),
  ...seg(0xdb, [0, 1, 2, 3]),
  ...seg(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
  ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]),
  0x12,
  0x34,
  0x56,
  0xff,
  0xd9,
]);
const texto = (b: Uint8Array) => String.fromCharCode(...b);

const DATOS_OK = {
  titulo: 'PRUEBA bordillo sin rebaje',
  descripcion: 'PRUEBA: descripción sintética, no real',
  lat: 40.6727,
  lng: -4.0889,
  categorias: ['vados-rebajes'],
  perfiles: ['movilidad_reducida'],
  referencia_lugar: 'PRUEBA calle ficticia',
};

describe('enviar-incidencia', () => {
  let llamadas: { url: string; init: RequestInit }[];
  let modulo: typeof import('../../supabase/functions/enviar-incidencia/index');

  /** Simula el entorno de la función; `recepcion` es el valor del secreto GSB_RECEPCION. */
  function simularEntorno(recepcion: string | undefined) {
    vi.stubGlobal('Deno', {
      env: {
        get: (n: string) =>
          ({
            SUPABASE_URL: 'https://prueba.invalid',
            SUPABASE_SERVICE_ROLE_KEY: 'eyJ.servicio.prueba',
            GSB_RECEPCION: recepcion,
          })[n],
      },
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    simularEntorno('abierta');
    llamadas = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        llamadas.push({ url, init });
        if (url.endsWith('/rpc/servidor_registrar_incidencia')) {
          return Response.json([
            {
              incidencia_id: '11111111-1111-4111-8111-111111111111',
              codigo_publico: 'GSB-2026-000001',
              codigo_seguimiento: 'ABCD-EFGH',
            },
          ]);
        }
        if (url.endsWith('/rpc/servidor_registrar_foto'))
          return Response.json('22222222-2222-4222-8222-222222222222');
        if (url.includes('/storage/v1/object/fotos-cuarentena/'))
          return Response.json({ Key: 'x' });
        return new Response('no', { status: 404 });
      }),
    );
    modulo = await import('../../supabase/functions/enviar-incidencia/index');
  });
  afterEach(() => vi.unstubAllGlobals());

  function peticion(datos: unknown, fotos: Uint8Array[] = [], trampa = '') {
    const f = new FormData();
    f.set('datos', JSON.stringify(datos));
    f.set('sitio_web', trampa);
    for (const foto of fotos)
      f.append('fotos', new File([foto as unknown as BlobPart], 'f.jpg', { type: 'image/jpeg' }));
    return new Request('https://prueba.invalid/functions/v1/enviar-incidencia', {
      method: 'POST',
      body: f,
      headers: { origin: ORIGEN, 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
    });
  }

  it('limpiarJpeg elimina EXIF/GPS y comentarios y conserva la imagen', () => {
    const limpio = modulo.limpiarJpeg(JPEG);
    expect(texto(JPEG)).toContain('GPS');
    expect(texto(limpio)).not.toContain('GPS');
    expect(texto(limpio)).not.toContain('comentario');
    expect(texto(limpio)).toContain('JFIF');
    expect([...limpio.slice(-5)]).toEqual([0x12, 0x34, 0x56, 0xff, 0xd9]);
  });

  it('limpiarJpeg rechaza lo que no es JPEG o está truncado', () => {
    expect(() => modulo.limpiarJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow(/JPEG/);
    expect(() => modulo.limpiarJpeg(JPEG.slice(0, 30))).toThrow(/dañada/);
  });

  it('validarDatos exige categoría válida, textos con longitud y consentimiento para el correo', () => {
    expect(modulo.validarDatos(DATOS_OK).categorias).toEqual(['vados-rebajes']);
    expect(() => modulo.validarDatos({ ...DATOS_OK, categorias: ['inventada'] })).toThrow(
      /tipo de barrera/,
    );
    expect(() => modulo.validarDatos({ ...DATOS_OK, titulo: 'abc' })).toThrow(/título/);
    expect(() => modulo.validarDatos({ ...DATOS_OK, lat: 'x' })).toThrow(/ubicación/);
    expect(() =>
      modulo.validarDatos({ ...DATOS_OK, contacto_email: 'prueba@ejemplo.invalid' }),
    ).toThrow(/consentimiento/);
    const c = modulo.validarDatos({
      ...DATOS_OK,
      contacto_email: 'prueba@ejemplo.invalid',
      consentimiento: true,
    });
    expect(c.contacto_email).toBe('prueba@ejemplo.invalid');
  });

  it('registra la incidencia, limpia y sube las fotos a cuarentena y devuelve los códigos', async () => {
    const r = await modulo.atender(peticion(DATOS_OK, [JPEG]));
    expect(r.status).toBe(201);
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGEN);
    expect(await r.json()).toEqual({
      codigo_publico: 'GSB-2026-000001',
      codigo_seguimiento: 'ABCD-EFGH',
      fotos_recibidas: 1,
      fotos_enviadas: 1,
    });
    const registro = llamadas.find((l) => l.url.endsWith('servidor_registrar_incidencia'))!;
    const cuerpo = JSON.parse(String(registro.init.body));
    expect(cuerpo.p_cliente).toBe('203.0.113.5');
    expect(cuerpo.p_foto_no_aportada).toBe(false);
    expect((registro.init.headers as Record<string, string>)['Content-Profile']).toBe('api');
    const subida = llamadas.find((l) => l.url.includes('fotos-cuarentena'))!;
    expect(subida.url).toMatch(
      /fotos-cuarentena\/11111111-1111-4111-8111-111111111111\/[0-9a-f-]{36}\.jpg$/,
    );
    expect(texto(subida.init.body as Uint8Array)).not.toContain('GPS');
  });

  it('sin fotos marca la incidencia como «sin foto aportada»', async () => {
    const r = await modulo.atender(peticion(DATOS_OK));
    expect(r.status).toBe(201);
    const cuerpo = JSON.parse(String(llamadas[0]!.init.body));
    expect(cuerpo.p_foto_no_aportada).toBe(true);
  });

  it('rechaza el envío si se rellena el campo trampa, sin tocar la base de datos', async () => {
    const r = await modulo.atender(peticion(DATOS_OK, [], 'https://spam.invalid'));
    expect(r.status).toBe(400);
    expect(llamadas).toEqual([]);
  });

  it('rechaza archivos que no son JPEG antes de registrar nada', async () => {
    const r = await modulo.atender(peticion(DATOS_OK, [new Uint8Array([0x47, 0x49, 0x46, 0x38])]));
    expect(r.status).toBe(400);
    expect(llamadas).toEqual([]);
  });

  it('traduce el límite de envíos de la base de datos a HTTP 429', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ code: 'GS429' }, { status: 400 })),
    );
    const r = await modulo.atender(peticion(DATOS_OK));
    expect(r.status).toBe(429);
  });

  it('identifica al cliente por el primer valor de x-forwarded-for', () => {
    const h = (c: Record<string, string>) => modulo.identificarCliente(new Headers(c));
    expect(h({ 'x-forwarded-for': '198.51.100.9, 10.0.0.1' })).toBe('198.51.100.9');
    expect(h({})).toBe('');
  });

  it('P-27: el modo GSB_IP_CLIENTE elige la cabecera; por defecto, el comportamiento anterior', () => {
    const cab = new Headers({
      'x-forwarded-for': '192.0.2.123, 198.51.100.9',
      'cf-connecting-ip': '198.51.100.9',
      'x-real-ip': '198.51.100.10',
    });
    const id = (modo?: string) => modulo.identificarCliente(cab, modo);
    expect(id(undefined)).toBe('192.0.2.123');
    expect(id('xff-primero')).toBe('192.0.2.123');
    expect(id('modo-desconocido')).toBe('192.0.2.123');
    expect(id('xff-ultimo')).toBe('198.51.100.9');
    expect(id('cf-connecting-ip')).toBe('198.51.100.9');
    expect(id('x-real-ip')).toBe('198.51.100.10');
    // Cabecera elegida ausente: clave vacía (solo actúa el límite global).
    const vacia = new Headers({ 'x-forwarded-for': '192.0.2.123' });
    expect(modulo.identificarCliente(vacia, 'cf-connecting-ip')).toBe('');
    expect(modulo.identificarCliente(vacia, 'x-real-ip')).toBe('');
    expect(modulo.identificarCliente(new Headers({ 'x-forwarded-for': ' , ' }), 'xff-ultimo')).toBe(
      '',
    );
    expect(modulo.identificarCliente(new Headers({ 'x-forwarded-for': ' , 198.51.100.9' }))).toBe(
      '',
    );
    expect(modulo.MODOS_IP_CLIENTE).toEqual([
      'xff-primero',
      'xff-ultimo',
      'cf-connecting-ip',
      'x-real-ip',
    ]);
  });

  it('rechaza fotografías de más de 5 MiB (límite del bucket público)', async () => {
    const grande = new Uint8Array(5 * 1024 * 1024 + 1);
    grande.set(JPEG);
    const r = await modulo.atender(peticion(DATOS_OK, [grande]));
    expect(r.status).toBe(413);
  });

  describe('cierre de la recepción en el servidor (GSB-118)', () => {
    for (const valor of [undefined, '', 'cerrada', 'si', 'true', 'ABIERTA', ' abierta']) {
      it(`con GSB_RECEPCION=${JSON.stringify(valor)} responde 503 sin tocar la base de datos`, async () => {
        vi.resetModules();
        simularEntorno(valor);
        const cerrado = await import('../../supabase/functions/enviar-incidencia/index');
        const r = await cerrado.atender(peticion(DATOS_OK, [JPEG]));
        expect(r.status).toBe(503);
        expect(await r.json()).toEqual({ error: cerrado.MENSAJE_RECEPCION_CERRADA });
        expect(r.headers.get('access-control-allow-origin')).toBe(ORIGEN);
        expect(llamadas).toEqual([]);
      });
    }

    it('cerrada, sigue respondiendo a OPTIONS para que el navegador lea el mensaje', async () => {
      vi.resetModules();
      simularEntorno(undefined);
      const cerrado = await import('../../supabase/functions/enviar-incidencia/index');
      const pre = await cerrado.atender(
        new Request('https://x.invalid', { method: 'OPTIONS', headers: { origin: ORIGEN } }),
      );
      expect(pre.status).toBe(204);
    });

    it('solo el valor exacto «abierta» admite envíos', async () => {
      const r = await modulo.atender(peticion(DATOS_OK));
      expect(r.status).toBe(201);
    });

    it('el cierre surte efecto en la siguiente petición, sin recargar la función', async () => {
      simularEntorno(undefined);
      const r = await modulo.atender(peticion(DATOS_OK));
      expect(r.status).toBe(503);
      expect(llamadas).toEqual([]);
    });
  });

  it('responde a OPTIONS (CORS) y no admite GET', async () => {
    const pre = await modulo.atender(
      new Request('https://x.invalid', { method: 'OPTIONS', headers: { origin: ORIGEN } }),
    );
    expect(pre.status).toBe(204);
    expect((await modulo.atender(new Request('https://x.invalid'))).status).toBe(405);
  });
});

describe('aprobar-foto', () => {
  let llamadas: { url: string; init: RequestInit }[];
  let perfil: { rol: string | null; mfa_verificado: boolean };
  let fallarModeracion: boolean;
  let modulo: typeof import('../../supabase/functions/aprobar-foto/index');
  const FOTO = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal('Deno', {
      env: {
        get: (n: string) =>
          ({
            SUPABASE_URL: 'https://prueba.invalid',
            SUPABASE_SERVICE_ROLE_KEY: 'eyJ.servicio.prueba',
            SUPABASE_ANON_KEY: 'eyJ.anonima.prueba',
          })[n],
      },
    });
    llamadas = [];
    perfil = { rol: 'moderador', mfa_verificado: true };
    fallarModeracion = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        llamadas.push({ url, init });
        if (url.endsWith('/rpc/mi_perfil')) return Response.json([perfil]);
        if (url.endsWith('/rpc/servidor_foto_pendiente'))
          return Response.json([{ ruta_cuarentena: 'inc/f.jpg' }]);
        if (url.endsWith('/storage/v1/object/copy')) return Response.json({ Key: 'x' });
        if (url.endsWith('/rpc/servidor_marcar_foto_procesada')) return Response.json(null);
        if (url.endsWith('/rpc/moderar_foto')) {
          return fallarModeracion
            ? Response.json({ code: '42501' }, { status: 403 })
            : Response.json(null);
        }
        if (url.endsWith('/storage/v1/object/fotos-publicas')) return Response.json([]);
        return new Response('no', { status: 404 });
      }),
    );
    modulo = await import('../../supabase/functions/aprobar-foto/index');
  });
  afterEach(() => vi.unstubAllGlobals());

  const peticion = (cuerpo: unknown, jwt = 'eyJ.persona.prueba') =>
    new Request('https://prueba.invalid/functions/v1/aprobar-foto', {
      method: 'POST',
      body: JSON.stringify(cuerpo),
      headers: {
        origin: ORIGEN,
        authorization: `Bearer ${jwt}`,
        'content-type': 'application/json',
      },
    });

  it('copia a fotos-publicas y aprueba con el JWT de la persona (auditado a su nombre)', async () => {
    const r = await modulo.atender(
      peticion({ foto: FOTO, texto_alternativo: 'PRUEBA: bordillo alto' }),
    );
    expect(r.status).toBe(200);
    const copia = JSON.parse(String(llamadas.find((l) => l.url.endsWith('/copy'))!.init.body));
    expect(copia).toEqual({
      bucketId: 'fotos-cuarentena',
      sourceKey: 'inc/f.jpg',
      destinationBucket: 'fotos-publicas',
      destinationKey: 'inc/f.jpg',
    });
    const moderar = llamadas.find((l) => l.url.endsWith('/rpc/moderar_foto'))!;
    expect((moderar.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer eyJ.persona.prueba',
    );
    const marcar = llamadas.find((l) => l.url.endsWith('servidor_marcar_foto_procesada'))!;
    expect((marcar.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer eyJ.servicio.prueba',
    );
  });

  it('sin MFA o sin rol no copia nada', async () => {
    perfil = { rol: 'moderador', mfa_verificado: false };
    expect(
      (await modulo.atender(peticion({ foto: FOTO, texto_alternativo: 'PRUEBA texto' }))).status,
    ).toBe(403);
    perfil = { rol: null, mfa_verificado: true };
    expect(
      (await modulo.atender(peticion({ foto: FOTO, texto_alternativo: 'PRUEBA texto' }))).status,
    ).toBe(403);
    expect(llamadas.some((l) => l.url.endsWith('/copy'))).toBe(false);
  });

  it('exige sesión, identificador válido y texto alternativo', async () => {
    expect(
      (await modulo.atender(peticion({ foto: FOTO, texto_alternativo: 'PRUEBA' }, 'nada'))).status,
    ).toBe(401);
    expect(
      (await modulo.atender(peticion({ foto: '../x', texto_alternativo: 'PRUEBA texto' }))).status,
    ).toBe(400);
    expect((await modulo.atender(peticion({ foto: FOTO, texto_alternativo: 'abc' }))).status).toBe(
      400,
    );
    expect(llamadas).toEqual([]);
  });

  it('si la aprobación falla, borra la copia pública', async () => {
    fallarModeracion = true;
    const r = await modulo.atender(
      peticion({ foto: FOTO, texto_alternativo: 'PRUEBA: bordillo alto' }),
    );
    expect(r.status).toBe(403);
    const borrado = llamadas.find((l) => l.init.method === 'DELETE')!;
    expect(borrado.url).toMatch(/fotos-publicas$/);
    expect(JSON.parse(String(borrado.init.body))).toEqual({ prefixes: ['inc/f.jpg'] });
  });
});

describe('purgar-archivos (P-44, GSB-124)', () => {
  const CLAVE = 'clave-de-purga-de-prueba-0123456789abcdef';
  let llamadas: { url: string; init: RequestInit }[];
  let lista: { foto_id: string; ruta_cuarentena: string; ruta_publica: string | null }[];
  let fallaStorage: boolean;
  let modulo: typeof import('../../supabase/functions/purgar-archivos/index');

  function simularEntorno(clave: string | undefined) {
    vi.stubGlobal('Deno', {
      env: {
        get: (n: string) =>
          ({
            SUPABASE_URL: 'https://prueba.invalid',
            SUPABASE_SERVICE_ROLE_KEY: 'eyJ.servicio.prueba',
            GSB_PURGA_CLAVE: clave,
          })[n],
      },
    });
  }
  const peticion = (clave = CLAVE) =>
    new Request('https://prueba.invalid/functions/v1/purgar-archivos', {
      method: 'POST',
      headers: { 'x-gsb-purga': clave },
    });

  beforeEach(async () => {
    vi.resetModules();
    simularEntorno(CLAVE);
    llamadas = [];
    fallaStorage = false;
    lista = [
      { foto_id: 'f1', ruta_cuarentena: 'inc1/a.jpg', ruta_publica: null },
      { foto_id: 'f2', ruta_cuarentena: 'inc2/b.jpg', ruta_publica: 'inc2/b.jpg' },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        llamadas.push({ url, init });
        if (url.endsWith('/rpc/servidor_fotos_para_borrar')) return Response.json(lista);
        if (url.endsWith('/rpc/servidor_confirmar_borrado_foto')) return Response.json(true);
        if (url.includes('/storage/v1/object/'))
          return fallaStorage ? new Response('error', { status: 500 }) : Response.json([]);
        return new Response('no', { status: 404 });
      }),
    );
    modulo = await import('../../supabase/functions/purgar-archivos/index');
  });
  afterEach(() => vi.unstubAllGlobals());

  for (const clave of [undefined, '', 'corta']) {
    it(`sin GSB_PURGA_CLAVE válida (${JSON.stringify(clave)}) está desactivada y no llama a nada`, async () => {
      simularEntorno(clave);
      const r = await modulo.atender(peticion());
      expect(r.status).toBe(503);
      expect(llamadas).toEqual([]);
    });
  }

  it('rechaza una clave incorrecta sin llamar a nada', async () => {
    const r = await modulo.atender(peticion('otra-clave-de-purga-0123456789abcdefgh'));
    expect(r.status).toBe(401);
    expect(llamadas).toEqual([]);
    expect(modulo.mismaClave('abc', 'abc')).toBe(true);
    expect(modulo.mismaClave('abc', 'abd')).toBe(false);
    expect(modulo.mismaClave('abc', 'abcd')).toBe(false);
  });

  it('borra primero el archivo (cuarentena y copia pública) y después confirma la fila', async () => {
    const r = await modulo.atender(peticion());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ revisadas: 2, borradas: 2, fallidas: 0 });
    const orden = llamadas.map((l) =>
      l.url.includes('/storage/')
        ? `${l.url.split('/object/')[1]}:${JSON.parse(String(l.init.body)).prefixes[0]}`
        : l.url.split('/rpc/')[1] === 'servidor_confirmar_borrado_foto'
          ? `confirmar:${JSON.parse(String(l.init.body)).p_foto}`
          : 'lista',
    );
    expect(orden).toEqual([
      'lista',
      'fotos-cuarentena:inc1/a.jpg',
      'confirmar:f1',
      'fotos-cuarentena:inc2/b.jpg',
      'fotos-publicas:inc2/b.jpg',
      'confirmar:f2',
    ]);
    expect(llamadas.every((l) => l.init.method === 'POST' || l.init.method === 'DELETE')).toBe(
      true,
    );
  });

  it('si Storage falla, NO borra la fila (se reintenta en la siguiente ejecución)', async () => {
    fallaStorage = true;
    const r = await modulo.atender(peticion());
    expect(r.status).toBe(207);
    expect(await r.json()).toEqual({ revisadas: 2, borradas: 0, fallidas: 2 });
    expect(llamadas.some((l) => l.url.endsWith('servidor_confirmar_borrado_foto'))).toBe(false);
  });

  it('solo admite POST y la respuesta no contiene rutas', async () => {
    expect((await modulo.atender(new Request('https://x.invalid'))).status).toBe(405);
    const texto = await (await modulo.atender(peticion())).text();
    expect(texto).not.toMatch(/inc1|jpg/);
  });
});

describe('exportar-fotos (P-41, propuesta D, GSB-139)', () => {
  const CLAVE = 'clave-de-copia-de-prueba-0123456789abcdef';
  const ID = 'c'.repeat(64);
  const FOTO = new Uint8Array([0xff, 0xd8, 0x50, 0x52, 0x55, 0x45, 0x42, 0x41, 0xff, 0xd9]);
  const CIFRADO = new Uint8Array([0xc1, 0x0c, 3, 1, 2, 3]);
  let llamadas: { url: string; init?: RequestInit }[];
  let encontrada: { bucket: string; ruta: string }[];
  let estadoStorage: number;
  let modulo: typeof import('../../supabase/functions/exportar-fotos/index');

  function simularEntorno(clave: string | undefined) {
    vi.stubGlobal('Deno', {
      env: {
        get: (n: string) =>
          ({
            SUPABASE_URL: 'https://prueba.invalid',
            SUPABASE_SERVICE_ROLE_KEY: 'eyJ.servicio.prueba',
            GSB_COPIA_FOTOS_CLAVE: clave,
          })[n],
      },
    });
  }
  const peticion = (cuerpo: unknown = { id: ID }, clave = CLAVE) =>
    new Request('https://prueba.invalid/functions/v1/exportar-fotos', {
      method: 'POST',
      headers: { 'x-gsb-copia': clave, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });

  beforeEach(async () => {
    vi.resetModules();
    simularEntorno(CLAVE);
    llamadas = [];
    encontrada = [{ bucket: 'fotos-cuarentena', ruta: 'inc1/original.jpg' }];
    estadoStorage = 200;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        llamadas.push({ url, init });
        if (url.endsWith('/rpc/servidor_foto_para_copia')) return Response.json(encontrada);
        if (url.endsWith('/rpc/servidor_cifrar_para_copia'))
          return Response.json(`\\x${Buffer.from(CIFRADO).toString('hex')}`);
        if (url.includes('/storage/v1/object/'))
          return estadoStorage === 200
            ? new Response(FOTO, { status: 200 })
            : new Response('error', { status: estadoStorage });
        return new Response('no', { status: 404 });
      }),
    );
    modulo = await import('../../supabase/functions/exportar-fotos/index');
  });
  afterEach(() => vi.unstubAllGlobals());

  for (const clave of [undefined, '', 'corta']) {
    it(`sin GSB_COPIA_FOTOS_CLAVE válida (${JSON.stringify(clave)}) está desactivada y no llama a nada`, async () => {
      simularEntorno(clave);
      expect((await modulo.atender(peticion())).status).toBe(503);
      expect(llamadas).toEqual([]);
    });
  }

  it('rechaza una clave incorrecta, otros métodos y huellas no válidas sin llamar a nada', async () => {
    expect(
      (await modulo.atender(peticion({ id: ID }, 'otra-clave-de-copia-0123456789abcdefgh'))).status,
    ).toBe(401);
    expect((await modulo.atender(new Request('https://x.invalid'))).status).toBe(405);
    for (const id of ['', '../x', 'C'.repeat(64), 'c'.repeat(63)])
      expect((await modulo.atender(peticion({ id }))).status, id).toBe(400);
    expect(llamadas).toEqual([]);
  });

  it('lee la foto de Storage DENTRO de Supabase, la cifra en la base de datos y devuelve solo el cifrado', async () => {
    const r = await modulo.atender(peticion());
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('application/pgp-encrypted');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(CIFRADO);
    expect(llamadas.map((l) => l.url.replace('https://prueba.invalid', ''))).toEqual([
      '/rest/v1/rpc/servidor_foto_para_copia',
      '/storage/v1/object/fotos-cuarentena/inc1/original.jpg',
      '/rest/v1/rpc/servidor_cifrar_para_copia',
    ]);
    expect(JSON.parse(String(llamadas[0]!.init!.body))).toEqual({ p_id: ID });
    expect(JSON.parse(String(llamadas[2]!.init!.body))).toEqual({
      p_datos: `\\x${Buffer.from(FOTO).toString('hex')}`,
    });
    // Sin claves S3: solo la clave de servicio, que nunca sale de Supabase.
    expect(llamadas.every((l) => !/s3|aws/i.test(l.url))).toBe(true);
  });

  it('una foto inexistente da 404 y un fallo de Storage, 502; nunca devuelve rutas', async () => {
    encontrada = [];
    const r1 = await modulo.atender(peticion());
    expect(r1.status).toBe(404);
    encontrada = [{ bucket: 'fotos-publicas', ruta: 'inc2/publica.jpg' }];
    estadoStorage = 404;
    expect((await modulo.atender(peticion())).status).toBe(404);
    estadoStorage = 500;
    const r3 = await modulo.atender(peticion());
    expect(r3.status).toBe(502);
    expect(await r3.text()).not.toMatch(/inc2|jpg/);
    expect(llamadas.some((l) => l.url.endsWith('servidor_cifrar_para_copia'))).toBe(false);
  });

  it('no sigue rutas ni buckets inesperados que viniesen de la base de datos', async () => {
    encontrada = [{ bucket: 'otro-bucket', ruta: 'x.jpg' }];
    expect((await modulo.atender(peticion())).status).toBe(500);
    encontrada = [{ bucket: 'fotos-publicas', ruta: '../secreto' }];
    expect((await modulo.atender(peticion())).status).toBe(500);
    expect(llamadas.some((l) => l.url.includes('/storage/'))).toBe(false);
  });
});
