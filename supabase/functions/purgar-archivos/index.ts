/**
 * Edge Function «purgar-archivos» (Deno, Supabase) · P-44 (GSB-124).
 *
 * Borra de verdad las fotografías rechazadas cuyo plazo de conservación ha vencido: primero el
 * ARCHIVO (cuarentena y, si quedara, la copia pública) con la API de Storage, y solo después la
 * fila (api.servidor_confirmar_borrado_foto). La base de datos no puede borrar archivos: si
 * borrara la fila antes, el archivo quedaría huérfano en la cuarentena.
 *
 * DESACTIVADA POR DEFECTO:
 *   · sin el secreto `GSB_PURGA_CLAVE` (32 caracteres o más) responde 503 y no hace nada;
 *   · aunque esté configurada, la lista sale vacía mientras VXG no apruebe el plazo
 *     (`conservacion_fotos_rechazadas_dias.aprobado_por_vxg`).
 *
 * La invoca la tarea programada de la base de datos (pg_cron + pg_net) con la cabecera
 * `x-gsb-purga`. Activarla requiere autorización: docs/conservacion-y-purgas.md.
 * Solo devuelve recuentos: nunca rutas ni datos.
 */

const entorno = (n: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(n);

const MAX_POR_EJECUCION = 50;

type FotoParaBorrar = { foto_id: string; ruta_cuarentena: string; ruta_publica: string | null };

/** Comparación en tiempo constante (no revela por el tiempo cuántos caracteres coinciden). */
export function mismaClave(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diferencia = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferencia === 0;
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
  const CLAVE_PURGA = entorno('GSB_PURGA_CLAVE') ?? '';

  if (peticion.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  if (CLAVE_PURGA.length < 32 || !URL_SUPABASE || !CLAVE_SERVICIO)
    return json({ error: 'Purga de archivos desactivada.' }, 503);
  if (!mismaClave(peticion.headers.get('x-gsb-purga') ?? '', CLAVE_PURGA))
    return json({ error: 'No autorizado.' }, 401);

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
  /** Borra un archivo. Un archivo que ya no existe cuenta como borrado (idempotente). */
  const borrarArchivo = async (bucket: string, ruta: string): Promise<boolean> => {
    const r = await fetch(`${URL_SUPABASE}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: cabeceras({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [ruta] }),
    }).catch(() => null);
    return Boolean(r?.ok);
  };

  try {
    const lista = await rpc<FotoParaBorrar[]>('servidor_fotos_para_borrar', {
      p_limite: MAX_POR_EJECUCION,
    });
    let borradas = 0;
    let fallidas = 0;
    for (const foto of lista) {
      const okCuarentena = await borrarArchivo('fotos-cuarentena', foto.ruta_cuarentena);
      const okPublica = foto.ruta_publica
        ? await borrarArchivo('fotos-publicas', foto.ruta_publica)
        : true;
      if (!okCuarentena || !okPublica) {
        // La fila se conserva: se reintentará en la siguiente ejecución.
        fallidas += 1;
        continue;
      }
      const confirmada = await rpc<boolean>('servidor_confirmar_borrado_foto', {
        p_foto: foto.foto_id,
      });
      if (confirmada) borradas += 1;
    }
    return json({ revisadas: lista.length, borradas, fallidas }, fallidas ? 207 : 200);
  } catch (e) {
    console.error('purga', e instanceof Error ? e.message : 'error');
    return json({ error: 'Error en la purga de archivos.' }, 500);
  }
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  (globalThis as unknown as { Deno: { serve(h: typeof atender): void } }).Deno.serve(atender);
}
