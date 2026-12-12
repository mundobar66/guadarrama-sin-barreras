/**
 * Edge Function «recuperar-incidencias» (Deno, Supabase). GSB-219, ADR-0025.
 *
 * Permite a quien dejó su correo al comunicar incidencias recibir un enlace temporal para ver
 * su estado, sin cuenta y sin el código privado. Cuerpo JSON:
 *   · { accion: 'solicitar', email, sitio_web }  → 202 SIEMPRE con el mismo mensaje
 *   · { accion: 'consultar', testigo }           → 200 { incidencias } o 404
 *
 * Seguridad:
 *   · DESACTIVADA salvo que el secreto `GSB_RECUPERACION` valga exactamente `activada` (503).
 *   · La respuesta a «solicitar» no revela si el correo tiene incidencias: el envío del correo
 *     se hace en segundo plano (EdgeRuntime.waitUntil), así que tampoco cambia el tiempo de
 *     respuesta. Límites por cliente, por correo y globales en la base de datos.
 *   · El enlace lleva un testigo aleatorio de 256 bits en el FRAGMENTO (#t=…), que el navegador
 *     no envía a ningún servidor ni en la cabecera Referer. La base de datos solo guarda su
 *     resumen. Caduca a los 30 minutos. Nunca se envía el código privado de seguimiento.
 *   · Correo por SMTP con TLS implícito (puerto 465). La contraseña solo existe en el secreto
 *     `GSB_SMTP_CLAVE` de la función; nunca en el repositorio ni en el navegador.
 */

const entorno = (n: string): string | undefined =>
  (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get(n);

const URL_SUPABASE = entorno('SUPABASE_URL') ?? '';
const CLAVE_SERVICIO = entorno('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ORIGENES = (
  entorno('GSB_ORIGENES') ?? 'https://barreras.vecinosporguadarrama.es,http://localhost:3000'
)
  .split(',')
  .map((o) => o.trim());

const recuperacionActivada = (): boolean => entorno('GSB_RECUPERACION') === 'activada';

export const MENSAJE_SOLICITUD =
  'Si esa dirección tiene incidencias, recibirás en unos minutos un enlace válido durante 30 minutos. Revisa también la carpeta de correo no deseado.';
export const MENSAJE_NO_DISPONIBLE = 'La recuperación por correo no está disponible.';
export const MENSAJE_ENLACE_NO_VALIDO = 'El enlace no es válido o ha caducado. Pide uno nuevo.';

class ErrorPeticion extends Error {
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

function json(cuerpo: unknown, estado: number, cors: HeadersInit): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      ...cors,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

async function rpc<T>(funcion: string, argumentos: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${URL_SUPABASE}/rest/v1/rpc/${funcion}`, {
    method: 'POST',
    headers: {
      apikey: CLAVE_SERVICIO,
      Authorization: `Bearer ${CLAVE_SERVICIO}`,
      'Content-Type': 'application/json',
      'Content-Profile': 'api',
      'Accept-Profile': 'api',
    },
    body: JSON.stringify(argumentos),
  });
  const cuerpo = (await r.json().catch(() => null)) as unknown;
  if (!r.ok) {
    const codigo = (cuerpo as { code?: string } | null)?.code;
    if (codigo === 'GS429') {
      throw new ErrorPeticion(429, 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.');
    }
    throw new Error(`rpc ${funcion} ${r.status}`);
  }
  return cuerpo as T;
}

/** Igual que en enviar-incidencia (P-27): el modo sale del secreto GSB_IP_CLIENTE. */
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
      return (cabeceras.get('x-forwarded-for') ?? '').split(',')[0]!.trim();
  }
}

export function correoValido(email: unknown): email is string {
  return (
    typeof email === 'string' &&
    email.trim().length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  );
}

// -----------------------------------------------------------------------------
// Correo
// -----------------------------------------------------------------------------

export type ConfiguracionCorreo = {
  servidor: string;
  puerto: number;
  usuario: string;
  clave: string;
  remitente: string;
  nombreRemitente: string;
  urlWeb: string;
};

export function configuracionCorreo(): ConfiguracionCorreo | null {
  const clave = entorno('GSB_SMTP_CLAVE') ?? '';
  if (!clave) return null;
  const usuario = entorno('GSB_SMTP_USUARIO') ?? 'barreras@vecinosporguadarrama.es';
  return {
    servidor: entorno('GSB_SMTP_SERVIDOR') ?? 'mail.vecinosporguadarrama.es',
    puerto: Number(entorno('GSB_SMTP_PUERTO') ?? '465'),
    usuario,
    clave,
    remitente: entorno('GSB_SMTP_REMITENTE') ?? usuario,
    nombreRemitente: 'Guadarrama sin barreras',
    urlWeb: (entorno('GSB_URL_WEB') ?? 'https://barreras.vecinosporguadarrama.es/').replace(
      /\/?$/,
      '/',
    ),
  };
}

const base64 = (t: string): string => {
  const bytes = new TextEncoder().encode(t);
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario);
};

export function textoCorreo(enlace: string): string {
  return [
    'Hola:',
    '',
    'Has pedido ver el estado de las incidencias que comunicaste en Guadarrama sin barreras.',
    '',
    'Abre este enlace (válido durante 30 minutos):',
    enlace,
    '',
    'Si no lo has pedido tú, ignora este mensaje: nadie podrá ver nada sin este enlace.',
    '',
    'Guadarrama sin barreras · Vecinos por Guadarrama',
    'https://barreras.vecinosporguadarrama.es',
  ].join('\r\n');
}

/** Mensaje RFC 5322 en UTF-8 con el cuerpo en base64 (sin problemas de puntos ni longitud). */
export function componerMensaje(
  cfg: ConfiguracionCorreo,
  destinatario: string,
  enlace: string,
  ahora = new Date(),
): string {
  const asunto = `=?UTF-8?B?${base64('Tus incidencias en Guadarrama sin barreras')}?=`;
  const nombre = `=?UTF-8?B?${base64(cfg.nombreRemitente)}?=`;
  const dominio = cfg.remitente.split('@')[1] ?? 'localhost';
  const cuerpo = base64(textoCorreo(enlace))
    .match(/.{1,76}/g)!
    .join('\r\n');
  return [
    `From: ${nombre} <${cfg.remitente}>`,
    `To: <${destinatario}>`,
    `Subject: ${asunto}`,
    `Date: ${ahora.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${dominio}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '',
    cuerpo,
  ].join('\r\n');
}

/** Conexión mínima que necesita el cliente SMTP (en producción, Deno.connectTls). */
export type Conexion = {
  read(p: Uint8Array): Promise<number | null>;
  write(p: Uint8Array): Promise<number>;
  close(): void;
};

/** Tiempo máximo de toda la conversación SMTP. Algunos servidores no contestan (o retrasan la
 * respuesta) cuando la autenticación falla: sin este límite, la tarea quedaría colgada. */
export const TIEMPO_MAXIMO_SMTP_MS = Number(entorno('GSB_SMTP_TIEMPO_MS') ?? '20000') || 20_000;

/** Cliente SMTP mínimo: EHLO, AUTH PLAIN, MAIL, RCPT, DATA, QUIT. Lanza si algo falla. */
export async function enviarSmtp(
  conexion: Conexion,
  cfg: ConfiguracionCorreo,
  destinatario: string,
  mensaje: string,
  tiempoMaximoMs = TIEMPO_MAXIMO_SMTP_MS,
): Promise<void> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const agotado = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => {
      try {
        conexion.close();
      } catch {
        /* ya cerrada */
      }
      rechazar(new Error('smtp: tiempo agotado'));
    }, tiempoMaximoMs);
  });
  try {
    await Promise.race([conversacionSmtp(conexion, cfg, destinatario, mensaje), agotado]);
  } finally {
    clearTimeout(temporizador);
  }
}

async function conversacionSmtp(
  conexion: Conexion,
  cfg: ConfiguracionCorreo,
  destinatario: string,
  mensaje: string,
): Promise<void> {
  const codificador = new TextEncoder();
  const decodificador = new TextDecoder();
  let pendiente = '';

  async function leerRespuesta(): Promise<{ codigo: number; texto: string }> {
    const lineas: string[] = [];
    for (;;) {
      const fin = pendiente.indexOf('\r\n');
      if (fin >= 0) {
        const linea = pendiente.slice(0, fin);
        pendiente = pendiente.slice(fin + 2);
        lineas.push(linea);
        if (/^\d{3} /.test(linea) || /^\d{3}$/.test(linea)) {
          return { codigo: Number(linea.slice(0, 3)), texto: lineas.join('\n') };
        }
        continue;
      }
      const bufer = new Uint8Array(4096);
      const n = await conexion.read(bufer);
      if (n === null) throw new Error('smtp: conexión cerrada');
      pendiente += decodificador.decode(bufer.subarray(0, n));
    }
  }

  async function orden(linea: string, esperado: number): Promise<void> {
    await conexion.write(codificador.encode(`${linea}\r\n`));
    const r = await leerRespuesta();
    if (r.codigo !== esperado) throw new Error(`smtp: ${linea.split(' ')[0]} → ${r.codigo}`);
  }

  try {
    const saludo = await leerRespuesta();
    if (saludo.codigo !== 220) throw new Error(`smtp: saludo ${saludo.codigo}`);
    await orden('EHLO barreras.vecinosporguadarrama.es', 250);
    await orden(`AUTH PLAIN ${base64(`\0${cfg.usuario}\0${cfg.clave}`)}`, 235);
    await orden(`MAIL FROM:<${cfg.remitente}>`, 250);
    await orden(`RCPT TO:<${destinatario}>`, 250);
    await orden('DATA', 354);
    await orden(`${mensaje}\r\n.`, 250);
    await conexion.write(codificador.encode('QUIT\r\n')).catch(() => 0);
  } finally {
    try {
      conexion.close();
    } catch {
      /* ya cerrada */
    }
  }
}

type Conectar = (cfg: ConfiguracionCorreo) => Promise<Conexion>;

const conectarTls: Conectar = (cfg) =>
  (
    globalThis as unknown as {
      Deno: { connectTls(o: { hostname: string; port: number }): Promise<Conexion> };
    }
  ).Deno.connectTls({ hostname: cfg.servidor, port: cfg.puerto });

/** Deja una tarea en segundo plano sin retrasar la respuesta (Supabase Edge Runtime). */
function enSegundoPlano(tarea: Promise<unknown>): void {
  const er = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  const protegida = tarea.catch((e) =>
    console.error('correo', e instanceof Error ? e.message : 'error'),
  );
  if (er) er.waitUntil(protegida);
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

// -----------------------------------------------------------------------------
// Petición
// -----------------------------------------------------------------------------

export async function atender(
  peticion: Request,
  conectar: Conectar = conectarTls,
): Promise<Response> {
  const cors = cabecerasCors(peticion.headers.get('origin'));
  if (peticion.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (peticion.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors);

  try {
    if (!recuperacionActivada()) throw new ErrorPeticion(503, MENSAJE_NO_DISPONIBLE);
    const cfg = configuracionCorreo();
    if (!URL_SUPABASE || !CLAVE_SERVICIO || !cfg) {
      throw new ErrorPeticion(503, MENSAJE_NO_DISPONIBLE);
    }
    if (Number(peticion.headers.get('content-length') ?? '0') > 4096) {
      throw new ErrorPeticion(413, 'Petición demasiado grande.');
    }
    const cuerpo = (await peticion.json().catch(() => null)) as Record<string, unknown> | null;
    if (!cuerpo || typeof cuerpo !== 'object') throw new ErrorPeticion(400, 'Petición no válida.');
    const cliente = identificarCliente(peticion.headers);

    if (cuerpo.accion === 'solicitar') {
      // Trampa para robots: misma respuesta, sin hacer nada.
      if (typeof cuerpo.sitio_web === 'string' && cuerpo.sitio_web.trim() !== '') {
        return json({ mensaje: MENSAJE_SOLICITUD }, 202, cors);
      }
      if (!(await verificarTurnstile(cuerpo.turnstile, cliente))) {
        throw new ErrorPeticion(400, MENSAJE_TURNSTILE);
      }
      if (!correoValido(cuerpo.email)) {
        throw new ErrorPeticion(400, 'Escribe una dirección de correo válida.');
      }
      const email = cuerpo.email.trim().toLowerCase();
      const testigo = await rpc<string | null>('servidor_solicitar_recuperacion', {
        p_email: email,
        p_cliente: cliente,
      });
      if (testigo) {
        const enlace = `${cfg.urlWeb}seguimiento/recuperar/#t=${testigo}`;
        enSegundoPlano(
          conectar(cfg).then((c) => enviarSmtp(c, cfg, email, componerMensaje(cfg, email, enlace))),
        );
      }
      return json({ mensaje: MENSAJE_SOLICITUD }, 202, cors);
    }

    if (cuerpo.accion === 'consultar') {
      const testigo = typeof cuerpo.testigo === 'string' ? cuerpo.testigo.trim() : '';
      if (!/^[0-9a-f]{64}$/.test(testigo)) throw new ErrorPeticion(404, MENSAJE_ENLACE_NO_VALIDO);
      const incidencias = await rpc<unknown[]>('servidor_consultar_recuperacion', {
        p_testigo: testigo,
        p_cliente: cliente,
      });
      if (!Array.isArray(incidencias) || incidencias.length === 0) {
        throw new ErrorPeticion(404, MENSAJE_ENLACE_NO_VALIDO);
      }
      return json({ incidencias }, 200, cors);
    }

    throw new ErrorPeticion(400, 'Petición no válida.');
  } catch (e) {
    if (e instanceof ErrorPeticion) return json({ error: e.message }, e.estado, cors);
    console.error('inesperado', e instanceof Error ? e.message : 'error');
    return json({ error: 'Error inesperado. Inténtalo de nuevo más tarde.' }, 500, cors);
  }
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  (
    globalThis as unknown as { Deno: { serve(h: (p: Request) => Promise<Response>): void } }
  ).Deno.serve((p) => atender(p));
}
