/**
 * Cloudflare Turnstile (GSB-223, ADR-0026): apagado por defecto en la web y en el servidor.
 * Sin red: se simulan la API del navegador y la verificación de Cloudflare.
 */
import { act, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const FUNCIONES = ['enviar-incidencia', 'recuperar-incidencias'] as const;
const TESTIGO = 'testigo-PRUEBA-0123456789';

async function cargarFuncion(nombre: (typeof FUNCIONES)[number], secreto?: string) {
  vi.stubGlobal('Deno', {
    env: {
      get: (n: string) =>
        ({
          SUPABASE_URL: 'https://prueba.invalid',
          SUPABASE_SERVICE_ROLE_KEY: 'eyJ.servicio.prueba',
          GSB_RECEPCION: 'abierta',
          GSB_RECUPERACION: 'activada',
          GSB_SMTP_CLAVE: 'clave-PRUEBA',
          GSB_TURNSTILE_SECRETO: secreto,
        })[n],
    },
  });
  vi.resetModules();
  return import(`../../supabase/functions/${nombre}/index.ts`) as Promise<{
    verificarTurnstile(t: unknown, ip: string, s?: string): Promise<boolean>;
    atender(p: Request): Promise<Response>;
    MENSAJE_TURNSTILE: string;
  }>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe.each(FUNCIONES)('verificación en el servidor: %s', (nombre) => {
  it('sin secreto no exige nada ni llama a Cloudflare (comportamiento actual)', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const m = await cargarFuncion(nombre);
    expect(await m.verificarTurnstile(undefined, '203.0.113.5')).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it('con secreto: exige testigo, lo envía a Cloudflare y falla cerrado', async () => {
    const llamadas: { url: string; cuerpo: string }[] = [];
    let respuesta: () => Response = () => Response.json({ success: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        llamadas.push({ url, cuerpo: String(init.body) });
        return respuesta();
      }),
    );
    const m = await cargarFuncion(nombre, 'secreto-PRUEBA');
    expect(await m.verificarTurnstile(null, '203.0.113.5')).toBe(false);
    expect(llamadas).toHaveLength(0);

    expect(await m.verificarTurnstile(TESTIGO, '203.0.113.5')).toBe(true);
    expect(llamadas[0]!.url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const enviado = new URLSearchParams(llamadas[0]!.cuerpo);
    expect(Object.fromEntries(enviado)).toEqual({
      secret: 'secreto-PRUEBA',
      response: TESTIGO,
      remoteip: '203.0.113.5',
    });

    respuesta = () => Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
    expect(await m.verificarTurnstile(TESTIGO, '')).toBe(false);
    respuesta = () => {
      throw new Error('sin red');
    };
    expect(await m.verificarTurnstile(TESTIGO, '')).toBe(false);
  });
});

describe('las funciones rechazan sin testigo cuando el secreto existe', () => {
  it('enviar-incidencia: 400 antes de tocar la base de datos', async () => {
    const f = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', f);
    const m = await cargarFuncion('enviar-incidencia', 'secreto-PRUEBA');
    const datos = new FormData();
    datos.set('datos', '{}');
    datos.set('sitio_web', '');
    const r = await m.atender(
      new Request('https://prueba.invalid/', { method: 'POST', body: datos }),
    );
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe(m.MENSAJE_TURNSTILE);
    expect(f).not.toHaveBeenCalled();
  });

  it('recuperar-incidencias: 400 al solicitar sin testigo', async () => {
    const f = vi.fn(async () => Response.json('x'));
    vi.stubGlobal('fetch', f);
    const m = await cargarFuncion('recuperar-incidencias', 'secreto-PRUEBA');
    const r = await m.atender(
      new Request('https://prueba.invalid/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accion: 'solicitar', email: 'a@ejemplo.invalid' }),
      }),
    );
    expect(r.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('web', () => {
  it('apagado salvo con una clave de sitio con formato válido', async () => {
    for (const valor of ['', 'no', 'clave']) {
      vi.stubEnv('NEXT_PUBLIC_GSB_TURNSTILE_SITIO', valor);
      vi.resetModules();
      expect((await import('@/config/turnstile')).turnstileActivado).toBe(false);
    }
    vi.stubEnv('NEXT_PUBLIC_GSB_TURNSTILE_SITIO', '0x4AAAAAAAPRUEBA');
    vi.resetModules();
    expect((await import('@/config/turnstile')).turnstileActivado).toBe(true);
  });

  it('la publicación solo la activa con la variable del repositorio (vacía por defecto)', () => {
    expect(readFileSync('.github/workflows/deploy.yml', 'utf8')).toContain(
      "NEXT_PUBLIC_GSB_TURNSTILE_SITIO: ${{ vars.GSB_TURNSTILE_SITIO || '' }}",
    );
  });

  it('el componente muestra el reto, entrega el testigo y lo renueva al reiniciar', async () => {
    vi.stubEnv('NEXT_PUBLIC_GSB_TURNSTILE_SITIO', '0x4AAAAAAAPRUEBA');
    vi.resetModules();
    let opciones: { sitekey: string; language: string; callback(t: string): void } | null = null;
    const api = {
      render: vi.fn((_el: HTMLElement, o: typeof opciones) => {
        opciones = o;
        return 'w1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    vi.stubGlobal('turnstile', api);
    window.turnstile = api as unknown as typeof window.turnstile;
    const { Turnstile } = await import('@/components/Turnstile');
    const testigos: (string | null)[] = [];
    const { rerender, unmount } = render(<Turnstile onTestigo={(t) => testigos.push(t)} />);
    await act(async () => {});
    expect(screen.getByText(/Comprobación de seguridad/)).toBeTruthy();
    expect(opciones).toMatchObject({ sitekey: '0x4AAAAAAAPRUEBA', language: 'es' });
    act(() => opciones!.callback(TESTIGO));
    expect(testigos).toEqual([TESTIGO]);
    rerender(<Turnstile onTestigo={(t) => testigos.push(t)} reinicio={1} />);
    expect(api.reset).toHaveBeenCalledWith('w1');
    expect(testigos.at(-1)).toBeNull();
    unmount();
    expect(api.remove).toHaveBeenCalledWith('w1');
    delete window.turnstile;
  });
});
