/**
 * Edge Function «exportar-fotos» (Deno, Supabase) · P-41, propuesta D (GSB-139).
 *
 * Devuelve UNA fotografía de la plataforma CIFRADA con la clave pública OpenPGP de las copias. La
 * lee de Storage DENTRO de Supabase y la cifra la base de datos (api.servidor_cifrar_para_copia),
 * así que la copia de seguridad no necesita claves S3 (globales, con escritura y borrado) y quien la
 * pide solo recibe texto cifrado.
 *
 * Petición: POST con la cabecera `x-gsb-copia` y el cuerpo `{"id": "<huella>"}`, donde la huella es
 * el SHA-256 de «bucket/ruta» que da gsb.exportar_copia_fotos_esperadas(). Nunca recibe ni devuelve
 * rutas.
 *
 * DESACTIVADA POR DEFECTO: sin el secreto `GSB_COPIA_FOTOS_CLAVE` (32 caracteres o más) responde 503
 * y no hace nada. Activarla requiere autorización: docs/copias-de-seguridad.md.
 */

const entorno = (n: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(n);

/** Las fotos originales tienen como máximo 5 MiB (enviar-incidencia); margen para otros formatos. */
export const MAX_BYTES = 6 * 1024 * 1024;

/** Comparación en tiempo constante (no revela por el tiempo cuántos caracteres coinciden). */
export function mismaClave(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diferencia = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferencia === 0;
}

/** Ruta de Storage segura: caracteres permitidos, sin «..» ni barra inicial. */
export const rutaValida = (ruta: string): boolean =>
  /^[A-Za-z0-9/_.-]+$/.test(ruta) && !ruta.startsWith('/') && !ruta.split('/').includes('..');

const aHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
function deHex(t: string): Uint8Array<ArrayBuffer> {
  const h = t.startsWith('\\x') ? t.slice(2) : t;
  if (!/^(?:[0-9a-f]{2})+$/i.test(h)) throw new Error('respuesta no hexadecimal');
  const b = new Uint8Array(h.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return b;
}

function json(cuerpo: unknown, estado: number): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function atender(peticion: Request): Promise<Response> {
  // Se leen en cada petición: desactivar (borrar el secreto) surte efecto sin desplegar.
  const URL_SUPABASE = entorno('SUPABASE_URL') ?? '';
  const CLAVE_SERVICIO = entorno('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const CLAVE_COPIA = entorno('GSB_COPIA_FOTOS_CLAVE') ?? '';

  if (peticion.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  if (CLAVE_COPIA.length < 32 || !URL_SUPABASE || !CLAVE_SERVICIO)
    return json({ error: 'Exportación de fotografías desactivada.' }, 503);
  if (!mismaClave(peticion.headers.get('x-gsb-copia') ?? '', CLAVE_COPIA))
    return json({ error: 'No autorizado.' }, 401);

  let id = '';
  try {
    id = String(((await peticion.json()) as { id?: unknown }).id ?? '');
  } catch {
    /* cuerpo no válido */
  }
  if (!/^[0-9a-f]{64}$/.test(id)) return json({ error: 'Petición no válida.' }, 400);

  const cabeceras = (extra: Record<string, string> = {}): Record<string, string> => {
    const h: Record<string, string> = { apikey: CLAVE_SERVICIO, ...extra };
    if (CLAVE_SERVICIO.startsWith('eyJ')) h.Authorization = `Bearer ${CLAVE_SERVICIO}`;
    return h;
  };
  const rpc = async <T>(funcion: string, parametros: Record<string, unknown>): Promise<T> => {
    const r = await fetch(`${URL_SUPABASE}/rest/v1/rpc/${funcion}`, {
      method: 'POST',
      headers: cabeceras({
        'Content-Type': 'application/json',
        'Content-Profile': 'api',
        'Accept-Profile': 'api',
      }),
      body: JSON.stringify(parametros),
    });
    if (!r.ok) throw new Error(`rpc ${funcion} ${r.status}`);
    return (await r.json()) as T;
  };

  try {
    const [foto] = await rpc<{ bucket: string; ruta: string }[]>('servidor_foto_para_copia', {
      p_id: id,
    });
    if (!foto) return json({ error: 'No existe.' }, 404);
    if (!['fotos-cuarentena', 'fotos-publicas'].includes(foto.bucket) || !rutaValida(foto.ruta))
      return json({ error: 'Foto no válida.' }, 500);

    const r = await fetch(`${URL_SUPABASE}/storage/v1/object/${foto.bucket}/${foto.ruta}`, {
      headers: cabeceras(),
    });
    if (r.status === 400 || r.status === 404) return json({ error: 'No existe.' }, 404);
    if (!r.ok) return json({ error: 'Error de Storage.' }, 502);
    const datos = new Uint8Array(await r.arrayBuffer());
    if (datos.length === 0 || datos.length > MAX_BYTES)
      return json({ error: 'Tamaño no válido.' }, 422);

    const cifrado = deHex(
      await rpc<string>('servidor_cifrar_para_copia', { p_datos: `\\x${aHex(datos)}` }),
    );
    return new Response(cifrado, {
      status: 200,
      headers: { 'Content-Type': 'application/pgp-encrypted', 'Cache-Control': 'no-store' },
    });
  } catch (e) {
    console.error('exportar-fotos', e instanceof Error ? e.message : 'error');
    return json({ error: 'Error al exportar la fotografía.' }, 500);
  }
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  (globalThis as unknown as { Deno: { serve(h: typeof atender): void } }).Deno.serve(atender);
}
