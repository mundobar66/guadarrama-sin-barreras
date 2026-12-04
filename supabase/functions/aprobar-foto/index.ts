/**
 * Edge Function «aprobar-foto» (Deno, Supabase).
 *
 * Aprueba una fotografía en cuarentena y la hace pública:
 *   1. comprueba, con el JWT de la persona, que pertenece al equipo y tiene MFA (api.mi_perfil)
 *   2. copia el archivo (ya sin metadatos, limpiado al recibirlo) de `fotos-cuarentena` a
 *      `fotos-publicas`, con service_role
 *   3. marca la foto como procesada (api.servidor_marcar_foto_procesada, solo service_role)
 *   4. registra la aprobación con el JWT de la persona (api.moderar_foto): queda auditada a su nombre
 * Si el paso 4 falla, se borra la copia pública.
 *
 * El rechazo de fotos no necesita esta función: el panel llama directamente a api.moderar_foto.
 */

const entorno = (n: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(n);

const URL_SUPABASE = entorno('SUPABASE_URL') ?? '';
const CLAVE_SERVICIO = entorno('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const CLAVE_ANONIMA = entorno('SUPABASE_ANON_KEY') ?? '';
const ORIGENES = (entorno('GSB_ORIGENES') ?? 'https://mundobar66.github.io,http://localhost:3000')
  .split(',')
  .map((o) => o.trim());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ErrorAprobacion extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

function cabecerasCors(origen: string | null): HeadersInit {
  const permitido = origen && ORIGENES.includes(origen) ? origen : ORIGENES[0]!;
  return {
    'Access-Control-Allow-Origin': permitido,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function cabecerasServicio(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { apikey: CLAVE_SERVICIO, ...extra };
  if (CLAVE_SERVICIO.startsWith('eyJ')) h.Authorization = `Bearer ${CLAVE_SERVICIO}`;
  return h;
}

async function rpc(
  funcion: string,
  parametros: Record<string, unknown>,
  jwtPersona?: string,
): Promise<unknown> {
  const base = {
    'Content-Type': 'application/json',
    'Content-Profile': 'api',
    'Accept-Profile': 'api',
  };
  const headers = jwtPersona
    ? { ...base, apikey: CLAVE_ANONIMA, Authorization: `Bearer ${jwtPersona}` }
    : cabecerasServicio(base);
  const r = await fetch(`${URL_SUPABASE}/rest/v1/rpc/${funcion}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(parametros),
  });
  const cuerpo = await r.json().catch(() => null);
  if (!r.ok) {
    console.error('rpc', funcion, r.status, (cuerpo as { code?: string } | null)?.code);
    if (r.status === 401 || r.status === 403) {
      throw new ErrorAprobacion(
        403,
        'Operación reservada al equipo de moderación con verificación en dos pasos.',
      );
    }
    throw new ErrorAprobacion(502, 'No se ha podido completar la aprobación.');
  }
  return cuerpo;
}

function json(cuerpo: unknown, estado: number, cors: HeadersInit): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      ...cors,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function atender(peticion: Request): Promise<Response> {
  const cors = cabecerasCors(peticion.headers.get('origin'));
  if (peticion.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (peticion.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors);

  let copiaPublica: string | null = null;
  try {
    if (!URL_SUPABASE || !CLAVE_SERVICIO || !CLAVE_ANONIMA) {
      throw new ErrorAprobacion(503, 'Servicio no configurado.');
    }
    const jwt = (peticion.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!jwt.startsWith('eyJ')) throw new ErrorAprobacion(401, 'Inicia sesión de nuevo.');

    const cuerpo = (await peticion.json().catch(() => null)) as {
      foto?: unknown;
      texto_alternativo?: unknown;
    } | null;
    const foto = typeof cuerpo?.foto === 'string' ? cuerpo.foto : '';
    const alt =
      typeof cuerpo?.texto_alternativo === 'string' ? cuerpo.texto_alternativo.trim() : '';
    if (!UUID.test(foto)) throw new ErrorAprobacion(400, 'Fotografía no válida.');
    if (alt.length < 5 || alt.length > 500) {
      throw new ErrorAprobacion(400, 'El texto alternativo debe tener entre 5 y 500 caracteres.');
    }

    // 1. ¿Es del equipo y ha verificado el segundo factor?
    const perfil = (await rpc('mi_perfil', {}, jwt)) as {
      rol: string | null;
      mfa_verificado: boolean;
    }[];
    if (!perfil[0]?.rol || !perfil[0].mfa_verificado) {
      throw new ErrorAprobacion(
        403,
        'Operación reservada al equipo de moderación con verificación en dos pasos.',
      );
    }

    // 2. Copia a la carpeta pública.
    const pendiente = (await rpc('servidor_foto_pendiente', { p_foto: foto })) as {
      ruta_cuarentena: string;
    }[];
    const ruta = pendiente[0]?.ruta_cuarentena;
    if (!ruta) throw new ErrorAprobacion(409, 'La fotografía no existe o ya se ha moderado.');
    const copia = await fetch(`${URL_SUPABASE}/storage/v1/object/copy`, {
      method: 'POST',
      headers: cabecerasServicio({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        bucketId: 'fotos-cuarentena',
        sourceKey: ruta,
        destinationBucket: 'fotos-publicas',
        destinationKey: ruta,
      }),
    });
    if (!copia.ok) {
      console.error('copia', copia.status, await copia.text().catch(() => ''));
      throw new ErrorAprobacion(502, 'No se ha podido publicar la fotografía.');
    }
    copiaPublica = ruta;

    // 3 y 4.
    await rpc('servidor_marcar_foto_procesada', { p_foto: foto, p_ruta_publica: ruta });
    await rpc(
      'moderar_foto',
      { p_foto: foto, p_decision: 'aprobada', p_texto_alternativo: alt },
      jwt,
    );
    copiaPublica = null;
    return json({ ruta_publica: ruta }, 200, cors);
  } catch (e) {
    if (copiaPublica) {
      await fetch(`${URL_SUPABASE}/storage/v1/object/fotos-publicas`, {
        method: 'DELETE',
        headers: cabecerasServicio({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: [copiaPublica] }),
      }).catch(() => undefined);
    }
    if (e instanceof ErrorAprobacion) return json({ error: e.message }, e.estado, cors);
    console.error('inesperado', e instanceof Error ? e.message : 'error');
    return json({ error: 'Error inesperado.' }, 500, cors);
  }
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  (globalThis as unknown as { Deno: { serve(h: typeof atender): void } }).Deno.serve(atender);
}
