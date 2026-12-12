/** Función temporal «diagnostico-smtp» (GSB-223) con conexión simulada: no se conecta a nada. */
import { afterEach, describe, expect, it, vi } from 'vitest';

function conexionFalsa(respuestas: string[]) {
  const salida = [...respuestas];
  const escrito: string[] = [];
  return {
    escrito,
    conexion: {
      async read(p: Uint8Array) {
        const t = salida.shift();
        if (t === undefined) return null;
        const b = new TextEncoder().encode(t);
        p.set(b);
        return b.length;
      },
      async write(p: Uint8Array) {
        escrito.push(new TextDecoder().decode(p));
        return p.length;
      },
      close() {},
    },
  };
}

describe('diagnostico-smtp', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function cargar(valor: string | undefined) {
    vi.stubGlobal('Deno', {
      env: { get: (n: string) => (n === 'GSB_SMTP_DIAGNOSTICO' ? valor : undefined) },
    });
    vi.resetModules();
    return import('../../supabase/functions/diagnostico-smtp/index');
  }

  it('está desactivada sin GSB_SMTP_DIAGNOSTICO=activado y no se conecta', async () => {
    const m = await cargar(undefined);
    const conectar = vi.fn();
    const r = await m.atender(new Request('https://x.invalid/'), conectar);
    expect(r.status).toBe(503);
    expect(conectar).not.toHaveBeenCalled();
  });

  it('comprueba saludo, EHLO y AUTH PLAIN sin enviar credenciales ni correo', async () => {
    const m = await cargar('activado');
    const f = conexionFalsa([
      '220 hola\r\n',
      '250-servidor\r\n250-AUTH LOGIN PLAIN\r\n250 HELP\r\n',
    ]);
    const r = await m.atender(new Request('https://x.invalid/'), async () => f.conexion);
    const cuerpo = await r.json();
    expect(cuerpo).toMatchObject({
      tls: true,
      saludo: 220,
      ehlo: 250,
      auth_plain: true,
      correcto: true,
    });
    expect(cuerpo.servidor).toBe('mail.vecinosporguadarrama.es');
    expect(cuerpo.puerto).toBe(465);
    expect(f.escrito.join('')).not.toMatch(/AUTH|MAIL|RCPT|DATA/);
  });

  it('informa del error si la conexión falla', async () => {
    const m = await cargar('activado');
    const r = await m.diagnosticar(
      async () => {
        throw new Error('Connection refused');
      },
      'mail.prueba.invalid',
      465,
    );
    expect(r).toMatchObject({ tls: false, error: 'Connection refused', correcto: false });
  });
});
