/**
 * Función «recuperar-incidencias» (GSB-219) con fetch y SMTP simulados: no se conecta a nada.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGEN = 'https://barreras.vecinosporguadarrama.es';
const TESTIGO = 'a'.repeat(64);
const CLAVE_PRUEBA = 'clave-smtp-PRUEBA';

type Modulo = typeof import('../../supabase/functions/recuperar-incidencias/index');

/** Servidor SMTP falso: responde a cada orden y guarda lo que recibe. */
function servidorFalso(fallarEn?: string) {
  const recibido: string[] = [];
  const salida: string[] = ['220-mail.prueba.invalid ESMTP\r\n220 listo\r\n'];
  let enDatos = false;
  let cerrada = false;
  const conexion = {
    async read(p: Uint8Array) {
      const t = salida.shift();
      if (t === undefined) return null;
      const b = new TextEncoder().encode(t);
      p.set(b);
      return b.length;
    },
    async write(p: Uint8Array) {
      const t = new TextDecoder().decode(p);
      recibido.push(t);
      const orden = t.split(/[ \r]/)[0]!;
      if (enDatos) {
        enDatos = false;
        salida.push('250 aceptado\r\n');
      } else if (fallarEn && orden === fallarEn) salida.push('535 rechazado\r\n');
      else if (orden === 'EHLO') salida.push('250-hola\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE\r\n');
      else if (orden === 'AUTH') salida.push('235 ok\r\n');
      else if (orden === 'DATA') {
        enDatos = true;
        salida.push('354 adelante\r\n');
      } else if (orden === 'QUIT') salida.push('221 adiós\r\n');
      else salida.push('250 ok\r\n');
      return p.length;
    },
    close() {
      cerrada = true;
    },
  };
  return { conexion, recibido, cerrada: () => cerrada };
}

describe('recuperar-incidencias', () => {
  let modulo: Modulo;
  let llamadas: { url: string; cuerpo: Record<string, unknown> }[];
  let tareas: Promise<unknown>[];
  let respuestaRpc: (funcion: string) => Response;

  function simularEntorno(valores: Record<string, string | undefined>) {
    vi.stubGlobal('Deno', {
      env: {
        get: (n: string) =>
          ({
            SUPABASE_URL: 'https://prueba.invalid',
            SUPABASE_SERVICE_ROLE_KEY: 'eyJ.servicio.prueba',
            GSB_RECUPERACION: 'activada',
            GSB_SMTP_CLAVE: CLAVE_PRUEBA,
            GSB_IP_CLIENTE: 'cf-connecting-ip',
            ...valores,
          })[n],
      },
    });
  }

  async function cargar(valores: Record<string, string | undefined> = {}) {
    simularEntorno(valores);
    vi.resetModules();
    modulo = await import('../../supabase/functions/recuperar-incidencias/index');
  }

  const peticion = (cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
    new Request('https://prueba.invalid/functions/v1/recuperar-incidencias', {
      method: 'POST',
      headers: { origin: ORIGEN, 'content-type': 'application/json', ...cabeceras },
      body: JSON.stringify(cuerpo),
    });

  beforeEach(async () => {
    llamadas = [];
    tareas = [];
    respuestaRpc = (f) =>
      f === 'servidor_solicitar_recuperacion'
        ? Response.json(TESTIGO)
        : Response.json([{ codigo_publico: 'GSB-2026-PRUEBA', estado: 'recibida' }]);
    vi.stubGlobal('EdgeRuntime', { waitUntil: (p: Promise<unknown>) => tareas.push(p) });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        llamadas.push({ url, cuerpo: JSON.parse(String(init.body)) });
        return respuestaRpc(url.split('/').at(-1)!);
      }),
    );
    await cargar();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('está desactivada sin GSB_RECUPERACION=activada o sin contraseña SMTP (503, sin tocar la base)', async () => {
    for (const valores of [
      { GSB_RECUPERACION: undefined },
      { GSB_RECUPERACION: 'si' },
      { GSB_SMTP_CLAVE: undefined },
    ]) {
      await cargar(valores);
      const r = await modulo.atender(peticion({ accion: 'solicitar', email: 'a@b.es' }));
      expect(r.status).toBe(503);
      expect((await r.json()).error).toBe(modulo.MENSAJE_NO_DISPONIBLE);
    }
    expect(llamadas).toHaveLength(0);
  });

  it('responde lo mismo exista o no el correo, y solo envía si hay testigo', async () => {
    const smtp = servidorFalso();
    const r1 = await modulo.atender(
      peticion(
        { accion: 'solicitar', email: ' Persona.Prueba@Ejemplo.invalid ' },
        { 'cf-connecting-ip': '203.0.113.5' },
      ),
      async () => smtp.conexion,
    );
    respuestaRpc = () => Response.json(null);
    const r2 = await modulo.atender(
      peticion({ accion: 'solicitar', email: 'nadie@ejemplo.invalid' }),
      async () => {
        throw new Error('no debe conectar');
      },
    );
    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(await r1.json()).toEqual(await r2.json());
    expect(llamadas[0]!.cuerpo).toEqual({
      p_email: 'persona.prueba@ejemplo.invalid',
      p_cliente: '203.0.113.5',
    });
    expect(tareas).toHaveLength(1);
    await Promise.all(tareas);
    const conversacion = smtp.recibido.join('');
    expect(conversacion).toContain('RCPT TO:<persona.prueba@ejemplo.invalid>');
    expect(conversacion).toContain('MAIL FROM:<barreras@vecinosporguadarrama.es>');
    expect(conversacion).not.toContain(CLAVE_PRUEBA); // va codificada en AUTH PLAIN
    expect(smtp.cerrada()).toBe(true);
  });

  it('el correo lleva el enlace con el testigo en el fragmento y ningún código privado', () => {
    const cfg = modulo.configuracionCorreo()!;
    const mensaje = modulo.componerMensaje(
      cfg,
      'a@ejemplo.invalid',
      `${cfg.urlWeb}seguimiento/recuperar/#t=${TESTIGO}`,
    );
    const [cabeceras, cuerpo] = mensaje.split('\r\n\r\n');
    expect(cabeceras).toMatch(/^From: =\?UTF-8\?B\?.+\?= <barreras@vecinosporguadarrama\.es>/);
    expect(cabeceras).toContain('Content-Type: text/plain; charset=UTF-8');
    const texto = Buffer.from(cuerpo!.replace(/\r\n/g, ''), 'base64').toString('utf8');
    expect(texto).toContain(
      `https://barreras.vecinosporguadarrama.es/seguimiento/recuperar/#t=${TESTIGO}`,
    );
    expect(texto).toContain('30 minutos');
    expect(texto).not.toMatch(/c[oó]digo privado/i);
    expect(cuerpo!.split('\r\n').every((l) => l.length <= 76)).toBe(true);
  });

  it('si el servidor SMTP rechaza, falla en segundo plano sin cambiar la respuesta', async () => {
    const smtp = servidorFalso('AUTH');
    const errores = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await modulo.atender(
      peticion({ accion: 'solicitar', email: 'a@ejemplo.invalid' }),
      async () => smtp.conexion,
    );
    expect(r.status).toBe(202);
    await Promise.all(tareas);
    expect(errores).toHaveBeenCalledWith('correo', 'smtp: AUTH → 535');
    expect(smtp.cerrada()).toBe(true);
    // El registro no incluye la dirección.
    expect(JSON.stringify(errores.mock.calls)).not.toContain('a@ejemplo.invalid');
  });

  it('si el servidor no contesta, corta la conexión al agotar el tiempo', async () => {
    let cerrada = false;
    let liberar: (n: number | null) => void = () => {};
    const muda = {
      read: () =>
        new Promise<number | null>((r) => {
          liberar = r;
        }),
      write: async (p: Uint8Array) => p.length,
      close() {
        cerrada = true;
        liberar(null);
      },
    };
    const cfg = modulo.configuracionCorreo()!;
    await expect(modulo.enviarSmtp(muda, cfg, 'a@ejemplo.invalid', 'x', 50)).rejects.toThrow(
      'smtp: tiempo agotado',
    );
    expect(cerrada).toBe(true);
  });

  it('la trampa para robots responde igual sin consultar la base', async () => {
    const r = await modulo.atender(
      peticion({ accion: 'solicitar', email: 'a@b.es', sitio_web: 'x' }),
    );
    expect(r.status).toBe(202);
    expect(llamadas).toHaveLength(0);
  });

  it('rechaza correos mal formados y traduce el límite GS429 a 429', async () => {
    expect(
      (await modulo.atender(peticion({ accion: 'solicitar', email: 'nocorreo' }))).status,
    ).toBe(400);
    respuestaRpc = () => Response.json({ code: 'GS429', message: 'x' }, { status: 400 });
    expect((await modulo.atender(peticion({ accion: 'solicitar', email: 'a@b.es' }))).status).toBe(
      429,
    );
  });

  it('consultar devuelve la lista o 404 si el enlace no vale', async () => {
    const r = await modulo.atender(peticion({ accion: 'consultar', testigo: TESTIGO }));
    expect(r.status).toBe(200);
    expect((await r.json()).incidencias).toHaveLength(1);
    expect(llamadas.at(-1)!.cuerpo).toMatchObject({ p_testigo: TESTIGO });

    expect((await modulo.atender(peticion({ accion: 'consultar', testigo: 'corto' }))).status).toBe(
      404,
    );
    respuestaRpc = () => Response.json([]);
    const caducado = await modulo.atender(peticion({ accion: 'consultar', testigo: TESTIGO }));
    expect(caducado.status).toBe(404);
    expect((await caducado.json()).error).toBe(modulo.MENSAJE_ENLACE_NO_VALIDO);
  });

  it('CORS solo para los orígenes permitidos y sin caché', async () => {
    const r = await modulo.atender(
      new Request('https://prueba.invalid/', {
        method: 'OPTIONS',
        headers: { origin: 'https://otro.invalid' },
      }),
    );
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGEN);
    const p = await modulo.atender(peticion({ accion: 'consultar', testigo: TESTIGO }));
    expect(p.headers.get('cache-control')).toBe('no-store');
    expect(p.headers.get('referrer-policy')).toBe('no-referrer');
  });
});
