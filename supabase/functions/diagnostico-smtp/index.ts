/**
 * Edge Function «diagnostico-smtp» (GSB-223). TEMPORAL: comprueba si las Edge Functions de Supabase
 * pueden abrir una conexión TLS al servidor de correo (puerto 465), sin credenciales y sin enviar nada:
 * lee el saludo, envía EHLO, mira si anuncia AUTH PLAIN y cierra con QUIT.
 *
 * Solo responde si el secreto `GSB_SMTP_DIAGNOSTICO` vale `activado`; si no, 503. Procedimiento y
 * retirada en docs/recuperacion-por-correo.md §6. Borrar la función y el secreto tras usarla.
 */
const entorno = (n: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(n);

type Conexion = {
  read(p: Uint8Array): Promise<number | null>;
  write(p: Uint8Array): Promise<number>;
  close(): void;
};
type Conectar = (o: { hostname: string; port: number }) => Promise<Conexion>;

export async function diagnosticar(
  conectar: Conectar,
  servidor: string,
  puerto: number,
  tiempoMs = 10_000,
): Promise<Record<string, unknown>> {
  const inicio = Date.now();
  const resultado: Record<string, unknown> = { servidor, puerto, tls: false };
  let conexion: Conexion | undefined;
  const temporizador = setTimeout(() => conexion?.close(), tiempoMs);
  try {
    conexion = await conectar({ hostname: servidor, port: puerto });
    resultado.tls = true;
    let pendiente = '';
    const leer = async (): Promise<string[]> => {
      const lineas: string[] = [];
      for (;;) {
        const fin = pendiente.indexOf('\r\n');
        if (fin >= 0) {
          const linea = pendiente.slice(0, fin);
          pendiente = pendiente.slice(fin + 2);
          lineas.push(linea);
          if (/^\d{3}( |$)/.test(linea)) return lineas;
          continue;
        }
        const b = new Uint8Array(4096);
        const n = await conexion!.read(b);
        if (n === null) throw new Error('conexión cerrada');
        pendiente += new TextDecoder().decode(b.subarray(0, n));
      }
    };
    resultado.saludo = Number((await leer())[0]!.slice(0, 3));
    await conexion.write(new TextEncoder().encode('EHLO barreras.vecinosporguadarrama.es\r\n'));
    const ehlo = await leer();
    resultado.ehlo = Number(ehlo.at(-1)!.slice(0, 3));
    resultado.auth_plain = ehlo.some((l) => /AUTH\b.*\bPLAIN\b/i.test(l));
    await conexion.write(new TextEncoder().encode('QUIT\r\n')).catch(() => 0);
  } catch (e) {
    resultado.error = e instanceof Error ? e.message : 'error';
  } finally {
    clearTimeout(temporizador);
    try {
      conexion?.close();
    } catch {
      /* ya cerrada */
    }
  }
  resultado.ms = Date.now() - inicio;
  resultado.correcto =
    resultado.saludo === 220 && resultado.ehlo === 250 && resultado.auth_plain === true;
  return resultado;
}

export async function atender(_peticion: Request, conectar?: Conectar): Promise<Response> {
  const cabeceras = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (entorno('GSB_SMTP_DIAGNOSTICO') !== 'activado') {
    return new Response(JSON.stringify({ error: 'Diagnóstico desactivado.' }), {
      status: 503,
      headers: cabeceras,
    });
  }
  const c =
    conectar ??
    ((o) => (globalThis as unknown as { Deno: { connectTls: Conectar } }).Deno.connectTls(o));
  const r = await diagnosticar(
    c,
    entorno('GSB_SMTP_SERVIDOR') ?? 'mail.vecinosporguadarrama.es',
    Number(entorno('GSB_SMTP_PUERTO') ?? '465'),
  );
  return new Response(JSON.stringify(r), { status: 200, headers: cabeceras });
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  (
    globalThis as unknown as { Deno: { serve(h: (p: Request) => Promise<Response>): void } }
  ).Deno.serve((p) => atender(p));
}
