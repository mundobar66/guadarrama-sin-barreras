/**
 * Recuperación de incidencias por correo (GSB-219, ADR-0025). Cliente de la función del
 * servidor `recuperar-incidencias`.
 *
 * - La solicitud recibe SIEMPRE la misma respuesta, exista o no el correo.
 * - El testigo del enlace llega en el fragmento (#t=…): no viaja a ningún servidor al abrir la
 *   página. Se lee, se borra de la barra de direcciones y solo se envía en el CUERPO de un POST.
 * - Nada se guarda en el navegador (ni localStorage, ni sessionStorage, ni cookies).
 */
import { cabecerasClavePublica, conexionDatos, urlFunciones } from '@/config/datos';
import { aResultado, type ResultadoSeguimiento } from './consulta';

const TIEMPO_MAXIMO_MS = 15_000;
export const PATRON_TESTIGO = /^[0-9a-f]{64}$/;

export class ErrorRecuperacion extends Error {
  constructor(
    message: string,
    readonly tipo: 'formato' | 'limite' | 'red' | 'no-disponible' | 'enlace' | 'respuesta',
  ) {
    super(message);
    this.name = 'ErrorRecuperacion';
  }
}

type Opciones = { configurada?: boolean; url?: string; fetchFn?: typeof fetch };

async function llamar(cuerpo: Record<string, unknown>, opciones: Opciones): Promise<Response> {
  const { configurada = conexionDatos.configurada, url = urlFunciones, fetchFn = fetch } = opciones;
  if (!configurada) {
    throw new ErrorRecuperacion('La recuperación por correo no está disponible.', 'no-disponible');
  }
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);
  let r: Response;
  try {
    r = await fetchFn(`${url}/recuperar-incidencias`, {
      method: 'POST',
      headers: { ...cabecerasClavePublica(), 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: controlador.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new ErrorRecuperacion(
      'No se ha podido conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.',
      'red',
    );
  } finally {
    clearTimeout(temporizador);
  }
  if (r.status === 429) {
    throw new ErrorRecuperacion(
      'Se han hecho demasiadas solicitudes desde esta conexión. Espera un rato e inténtalo de nuevo.',
      'limite',
    );
  }
  if (r.status === 503) {
    throw new ErrorRecuperacion('La recuperación por correo no está disponible.', 'no-disponible');
  }
  return r;
}

export function correoValido(email: string): boolean {
  const t = email.trim();
  return t.length > 0 && t.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
}

/** Pide el enlace. Devuelve el mensaje genérico del servidor. */
export async function solicitarRecuperacion(
  email: string,
  trampa = '',
  opciones: Opciones = {},
  testigoTurnstile: string | null = null,
): Promise<string> {
  if (!correoValido(email)) {
    throw new ErrorRecuperacion(
      'Escribe una dirección de correo válida, como nombre@ejemplo.es.',
      'formato',
    );
  }
  const r = await llamar(
    {
      accion: 'solicitar',
      email: email.trim(),
      sitio_web: trampa,
      ...(testigoTurnstile ? { turnstile: testigoTurnstile } : {}),
    },
    opciones,
  );
  const cuerpo = (await r.json().catch(() => null)) as {
    mensaje?: unknown;
    error?: unknown;
  } | null;
  if (r.status === 202 && typeof cuerpo?.mensaje === 'string') return cuerpo.mensaje;
  if (r.status === 400 && typeof cuerpo?.error === 'string') {
    throw new ErrorRecuperacion(cuerpo.error, 'formato');
  }
  throw new ErrorRecuperacion('No se ha podido hacer la solicitud. Inténtalo más tarde.', 'red');
}

/** Lee el testigo del fragmento de la dirección (#t=…). */
export function testigoDelFragmento(hash: string): string | null {
  const t = new URLSearchParams(hash.replace(/^#/, '')).get('t') ?? '';
  return PATRON_TESTIGO.test(t) ? t : null;
}

/** Consulta las incidencias del enlace. */
export async function consultarRecuperacion(
  testigo: string,
  opciones: Opciones = {},
): Promise<ResultadoSeguimiento[]> {
  if (!PATRON_TESTIGO.test(testigo)) {
    throw new ErrorRecuperacion('El enlace no es válido o ha caducado. Pide uno nuevo.', 'enlace');
  }
  const r = await llamar({ accion: 'consultar', testigo }, opciones);
  if (r.status === 404) {
    throw new ErrorRecuperacion('El enlace no es válido o ha caducado. Pide uno nuevo.', 'enlace');
  }
  const cuerpo = (await r.json().catch(() => null)) as { incidencias?: unknown } | null;
  if (!r.ok || !Array.isArray(cuerpo?.incidencias)) {
    throw new ErrorRecuperacion('No se ha podido hacer la consulta. Inténtalo más tarde.', 'red');
  }
  const lista = cuerpo.incidencias.map(aResultado);
  if (lista.some((f) => f === null)) {
    throw new ErrorRecuperacion('La respuesta del servidor no es válida.', 'respuesta');
  }
  return lista as ResultadoSeguimiento[];
}
