/**
 * Edge Function «enviar-incidencia» (Deno, Supabase).
 *
 * Recibe una incidencia del formulario público (multipart/form-data, sin registro):
 *   · campo `datos`: JSON con la incidencia
 *   · campo `sitio_web`: trampa para robots (debe llegar vacío)
 *   · campos `fotos`: hasta 6 JPEG (el navegador ya los recodifica)
 *
 * Seguridad:
 *   · valida todos los campos (la base de datos vuelve a validarlos)
 *   · límite de envíos por cliente y global en la base de datos (IP seudonimizada con sal)
 *   · comprueba la firma JPEG y ELIMINA EN EL SERVIDOR los metadatos (EXIF/GPS, XMP, comentarios)
 *   · las fotos van al bucket privado `fotos-cuarentena`; nada es público hasta moderarlo
 *   · la clave service_role solo existe en el entorno de la función (nunca en el navegador)
 *   · CIERRE EN EL SERVIDOR (GSB-118): solo acepta envíos si el secreto `GSB_RECEPCION` vale
 *     exactamente `abierta`. Sin él, o con cualquier otro valor, responde 503 sin leer el cuerpo
 *     ni tocar la base de datos. Cerrada por defecto: abrir o volver a cerrar no exige desplegar.
 */

// Lectura del entorno tolerante a Node para poder probar el módulo con Vitest.
const entorno = (n: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(n);

const URL_SUPABASE = entorno('SUPABASE_URL') ?? '';
const CLAVE_SERVICIO = entorno('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ORIGENES = (entorno('GSB_ORIGENES') ?? 'https://mundobar66.github.io,http://localhost:3000')
  .split(',')
  .map((o) => o.trim());

// Se lee en CADA petición (no al cargar): un cierre urgente afecta también a instancias activas.
const recepcionAbierta = (): boolean => entorno('GSB_RECEPCION') === 'abierta';
export const MENSAJE_RECEPCION_CERRADA =
  'La recepción de incidencias está cerrada temporalmente. Inténtalo más adelante.';

const MAX_FOTOS = 6;
// No puede superar el límite del bucket fotos-publicas (5 MiB): si no, la foto nunca podría
// aprobarse (aprobar-foto la copia allí tal cual). El navegador ya la reduce a 2048 px.
const MAX_BYTES_FOTO = 5 * 1024 * 1024;
const MAX_BYTES_TOTAL = MAX_FOTOS * MAX_BYTES_FOTO;

// Copia de los catálogos de la base de datos (una prueba unitaria comprueba que coinciden).
const CATEGORIAS = new Set([
  'aceras-pavimentos',
  'vados-rebajes',
  'escalones-sin-rampa',
  'rampas-inadecuadas',
  'obstaculos-via-publica',
  'pasos-peatones',
  'aparcamiento-pmr',
  'accesos-edificios-publicos',
  'paradas-transporte',
  'parques-espacios-publicos',
  'senalizacion-iluminacion',
  'barreras-visuales',
  'barreras-auditivas',
  'barreras-cognitivas',
  'otras',
]);
const PERFILES = new Set([
  'movilidad_reducida',
  'discapacidad_fisica',
  'discapacidad_visual',
  'discapacidad_auditiva',
  'discapacidad_cognitiva',
  'personas_mayores',
  'carritos_infantiles',
]);

type Datos = {
  titulo: string;
  descripcion: string;
  lat: number;
  lng: number;
  categorias: string[];
  perfiles: string[];
  referencia_lugar: string | null;
  contacto_nombre: string | null;
  contacto_email: string | null;
  consentimiento: boolean;
};

class ErrorEnvio extends Error {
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

function texto(v: unknown, min: number, max: number, campo: string): string {
  if (typeof v !== 'string') throw new ErrorEnvio(400, `Falta el campo «${campo}».`);
  const t = v.trim();
  if (t.length < min || t.length > max) {
    throw new ErrorEnvio(400, `El campo «${campo}» debe tener entre ${min} y ${max} caracteres.`);
  }
  return t;
}

function opcional(v: unknown, max: number, campo: string): string | null {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return null;
  return texto(v, 1, max, campo);
}

export function validarDatos(bruto: unknown): Datos {
  if (!bruto || typeof bruto !== 'object') throw new ErrorEnvio(400, 'Datos no válidos.');
  const d = bruto as Record<string, unknown>;
  const lat = Number(d.lat);
  const lng = Number(d.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new ErrorEnvio(400, 'La ubicación no es válida.');
  }
  const categorias = Array.isArray(d.categorias) ? d.categorias : [];
  if (
    categorias.length < 1 ||
    categorias.length > 3 ||
    !categorias.every((c) => typeof c === 'string' && CATEGORIAS.has(c))
  ) {
    throw new ErrorEnvio(400, 'Elige un tipo de barrera válido.');
  }
  const perfiles = Array.isArray(d.perfiles) ? d.perfiles : [];
  if (!perfiles.every((p) => typeof p === 'string' && PERFILES.has(p))) {
    throw new ErrorEnvio(400, 'Perfil de personas afectadas no válido.');
  }
  const email = opcional(d.contacto_email, 254, 'correo electrónico');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ErrorEnvio(400, 'El correo electrónico no es válido.');
  }
  const consentimiento = d.consentimiento === true;
  if (email && !consentimiento) {
    throw new ErrorEnvio(400, 'Para guardar tu correo necesitamos tu consentimiento.');
  }
  return {
    titulo: texto(d.titulo, 5, 120, 'título'),
    descripcion: texto(d.descripcion, 10, 4000, 'descripción'),
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    categorias: [...new Set(categorias as string[])],
    perfiles: [...new Set(perfiles as string[])],
    referencia_lugar: opcional(d.referencia_lugar, 500, 'referencia del lugar'),
    contacto_nombre: email ? opcional(d.contacto_nombre, 120, 'nombre') : null,
    contacto_email: email,
    consentimiento: email ? consentimiento : false,
  };
}

/**
 * Devuelve una copia del JPEG sin segmentos APP1–APP15 (EXIF, GPS, XMP, ICC…) ni comentarios.
 * Lanza un error si el archivo no es un JPEG con estructura válida.
 */
export function limpiarJpeg(entrada: Uint8Array): Uint8Array {
  if (entrada.length < 4 || entrada[0] !== 0xff || entrada[1] !== 0xd8 || entrada[2] !== 0xff) {
    throw new ErrorEnvio(400, 'Solo se admiten fotografías JPEG.');
  }
  const partes: Uint8Array[] = [entrada.subarray(0, 2)];
  let i = 2;
  let conFrame = false;
  while (i + 4 <= entrada.length) {
    if (entrada[i] !== 0xff) throw new ErrorEnvio(400, 'La fotografía está dañada.');
    const marcador = entrada[i + 1]!;
    if (marcador === 0xff) {
      i += 1; // relleno
      continue;
    }
    const largo = (entrada[i + 2]! << 8) | entrada[i + 3]!;
    if (largo < 2 || i + 2 + largo > entrada.length) {
      throw new ErrorEnvio(400, 'La fotografía está dañada.');
    }
    if (marcador >= 0xc0 && marcador <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marcador)) {
      conFrame = true;
    }
    if (marcador === 0xda) {
      // Inicio de los datos de imagen: se copia el resto tal cual.
      if (!conFrame) throw new ErrorEnvio(400, 'La fotografía está dañada.');
      partes.push(entrada.subarray(i));
      const total = partes.reduce((n, p) => n + p.length, 0);
      const salida = new Uint8Array(total);
      let o = 0;
      for (const p of partes) {
        salida.set(p, o);
        o += p.length;
      }
      return salida;
    }
    const descartar = (marcador >= 0xe1 && marcador <= 0xef) || marcador === 0xfe;
    if (!descartar) partes.push(entrada.subarray(i, i + 2 + largo));
    i += 2 + largo;
  }
  throw new ErrorEnvio(400, 'La fotografía está dañada.');
}

function cabecerasServicio(extra: Record<string, string> = {}): HeadersInit {
  const h: Record<string, string> = { apikey: CLAVE_SERVICIO, ...extra };
  if (CLAVE_SERVICIO.startsWith('eyJ')) h.Authorization = `Bearer ${CLAVE_SERVICIO}`;
  return h;
}

async function rpc<T>(funcion: string, parametros: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${URL_SUPABASE}/rest/v1/rpc/${funcion}`, {
    method: 'POST',
    headers: cabecerasServicio({
      'Content-Type': 'application/json',
      'Content-Profile': 'api',
      'Accept-Profile': 'api',
    }),
    body: JSON.stringify(parametros),
  });
  const cuerpo = await r.json().catch(() => null);
  if (!r.ok) {
    const codigo = (cuerpo as { code?: string } | null)?.code;
    if (codigo === 'GS429') {
      throw new ErrorEnvio(429, 'Se han recibido demasiados envíos. Inténtalo de nuevo más tarde.');
    }
    console.error('rpc', funcion, r.status, codigo);
    if (codigo === '23514')
      throw new ErrorEnvio(400, 'Algún dato no es válido (¿la ubicación está en Guadarrama?).');
    throw new ErrorEnvio(502, 'No se ha podido guardar la incidencia.');
  }
  return cuerpo as T;
}

async function subirFoto(ruta: string, contenido: Uint8Array): Promise<void> {
  const r = await fetch(`${URL_SUPABASE}/storage/v1/object/fotos-cuarentena/${ruta}`, {
    method: 'POST',
    headers: cabecerasServicio({ 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }),
    body: contenido as unknown as BodyInit,
  });
  if (!r.ok) throw new Error(`almacenamiento ${r.status}`);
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

/**
 * Clave del cliente para el límite de envíos (la IP nunca se guarda: se seudonimiza).
 *
 * P-27 (GSB-199): el primer valor de `x-forwarded-for` puede venir del propio cliente. El modo se
 * elige con el secreto `GSB_IP_CLIENTE` de la función, una vez hecho el diagnóstico de
 * `docs/procedimiento-p27-cabecera-cliente.md`:
 *   · sin definir o `xff-primero`: primer valor de `x-forwarded-for` (comportamiento anterior);
 *   · `xff-ultimo`: último valor de `x-forwarded-for` (el que añade el último proxy);
 *   · `cf-connecting-ip`: cabecera que fija Cloudflare (el cliente no puede imponerla);
 *   · `x-real-ip`: cabecera que fija el proxy de Supabase, si existe.
 * Un modo desconocido se trata como el anterior. Si la cabecera elegida falta, la clave queda
 * vacía y solo actúa el límite global por hora (como hasta ahora sin cabecera).
 */
export const MODOS_IP_CLIENTE = [
  'xff-primero',
  'xff-ultimo',
  'cf-connecting-ip',
  'x-real-ip',
] as const;
export type ModoIpCliente = (typeof MODOS_IP_CLIENTE)[number];

export function identificarCliente(
  cabeceras: Headers,
  modo: string | undefined = entorno('GSB_IP_CLIENTE'),
): string {
  const xff = (cabeceras.get('x-forwarded-for') ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  switch (modo) {
    case 'xff-ultimo':
      return xff.at(-1) ?? '';
    case 'cf-connecting-ip':
      return (cabeceras.get('cf-connecting-ip') ?? '').trim();
    case 'x-real-ip':
      return (cabeceras.get('x-real-ip') ?? '').trim();
    default:
      // Idéntico al código anterior (499d446), también con valores vacíos.
      return (cabeceras.get('x-forwarded-for') ?? '').split(',')[0]!.trim();
  }
}

/**
 * Cloudflare Turnstile (ADR-0026). Sin el secreto `GSB_TURNSTILE_SECRETO` no se exige nada (igual
 * que antes). Con él, el testigo es obligatorio y se comprueba con Cloudflare; si Cloudflare no
 * responde, se rechaza (falla cerrado). Para desactivarlo al momento, borrar el secreto.
 */
export const MENSAJE_TURNSTILE =
  'No se ha podido completar la comprobación de seguridad. Recarga la página e inténtalo de nuevo.';

export async function verificarTurnstile(
  testigo: unknown,
  ip: string,
  secreto: string | undefined = entorno('GSB_TURNSTILE_SECRETO'),
): Promise<boolean> {
  if (!secreto) return true;
  if (typeof testigo !== 'string' || testigo.length < 10 || testigo.length > 2048) return false;
  const cuerpo = new URLSearchParams({ secret: secreto, response: testigo });
  if (ip) cuerpo.set('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: cuerpo,
      signal: AbortSignal.timeout(8000),
    });
    const datos = (await r.json().catch(() => null)) as { success?: unknown } | null;
    return r.ok && datos?.success === true;
  } catch {
    return false;
  }
}

export async function atender(peticion: Request): Promise<Response> {
  const cors = cabecerasCors(peticion.headers.get('origin'));
  if (peticion.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (peticion.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors);

  try {
    if (!recepcionAbierta()) throw new ErrorEnvio(503, MENSAJE_RECEPCION_CERRADA);
    if (!URL_SUPABASE || !CLAVE_SERVICIO) throw new ErrorEnvio(503, 'Servicio no configurado.');
    const longitud = Number(peticion.headers.get('content-length') ?? '0');
    if (longitud > MAX_BYTES_TOTAL + 100_000)
      throw new ErrorEnvio(413, 'El envío es demasiado grande.');

    const formulario = await peticion.formData().catch(() => {
      throw new ErrorEnvio(400, 'Formato de envío no válido.');
    });

    // Trampa para robots: un campo oculto que las personas nunca rellenan.
    const trampa = formulario.get('sitio_web');
    if (typeof trampa === 'string' && trampa.trim() !== '') {
      return json({ error: 'Envío no aceptado.' }, 400, cors);
    }

    if (
      !(await verificarTurnstile(formulario.get('turnstile'), identificarCliente(peticion.headers)))
    ) {
      throw new ErrorEnvio(400, MENSAJE_TURNSTILE);
    }

    let bruto: unknown;
    try {
      bruto = JSON.parse(String(formulario.get('datos') ?? ''));
    } catch {
      throw new ErrorEnvio(400, 'Datos no válidos.');
    }
    const datos = validarDatos(bruto);

    const archivos = formulario
      .getAll('fotos')
      .filter(
        (f): f is File =>
          typeof f === 'object' &&
          f !== null &&
          typeof (f as Blob).arrayBuffer === 'function' &&
          (f as Blob).size > 0,
      );
    if (archivos.length > MAX_FOTOS)
      throw new ErrorEnvio(400, `Puedes adjuntar como máximo ${MAX_FOTOS} fotografías.`);
    const fotos: Uint8Array[] = [];
    let total = 0;
    for (const archivo of archivos) {
      if (archivo.size > MAX_BYTES_FOTO)
        throw new ErrorEnvio(413, 'Alguna fotografía es demasiado grande.');
      total += archivo.size;
      if (total > MAX_BYTES_TOTAL) throw new ErrorEnvio(413, 'El envío es demasiado grande.');
      fotos.push(limpiarJpeg(new Uint8Array(await archivo.arrayBuffer())));
    }

    const cliente = identificarCliente(peticion.headers);
    const [fila] = await rpc<
      { incidencia_id: string; codigo_publico: string; codigo_seguimiento: string }[]
    >('servidor_registrar_incidencia', {
      p_cliente: cliente,
      p_titulo: datos.titulo,
      p_descripcion: datos.descripcion,
      p_lat: datos.lat,
      p_lng: datos.lng,
      p_categorias: datos.categorias,
      p_perfiles: datos.perfiles,
      p_referencia_lugar: datos.referencia_lugar,
      p_foto_no_aportada: fotos.length === 0,
      p_motivo_sin_foto: fotos.length === 0 ? 'No se aportó fotografía en el formulario' : null,
      p_contacto_nombre: datos.contacto_nombre,
      p_contacto_email: datos.contacto_email,
      p_contacto_telefono: null,
      p_consentimiento: datos.consentimiento,
    });
    if (!fila) throw new ErrorEnvio(502, 'No se ha podido guardar la incidencia.');

    let recibidas = 0;
    for (const foto of fotos) {
      const ruta = `${fila.incidencia_id}/${crypto.randomUUID()}.jpg`;
      try {
        await subirFoto(ruta, foto);
        await rpc('servidor_registrar_foto', {
          p_incidencia: fila.incidencia_id,
          p_ruta_cuarentena: ruta,
        });
        recibidas += 1;
      } catch (e) {
        console.error('foto', e instanceof Error ? e.message : 'error');
      }
    }

    return json(
      {
        codigo_publico: fila.codigo_publico,
        codigo_seguimiento: fila.codigo_seguimiento,
        fotos_recibidas: recibidas,
        fotos_enviadas: fotos.length,
      },
      201,
      cors,
    );
  } catch (e) {
    if (e instanceof ErrorEnvio) return json({ error: e.message }, e.estado, cors);
    console.error('inesperado', e instanceof Error ? e.message : 'error');
    return json({ error: 'Error inesperado. Inténtalo de nuevo más tarde.' }, 500, cors);
  }
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  (globalThis as unknown as { Deno: { serve(h: typeof atender): void } }).Deno.serve(atender);
}
