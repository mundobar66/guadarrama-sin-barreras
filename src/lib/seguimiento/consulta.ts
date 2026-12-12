/**
 * Consulta pública del estado de una incidencia con el código PRIVADO de seguimiento (GSB-095).
 *
 * Usa `api.consultar_seguimiento(p_codigo)`, que ya existe en producción. El código:
 * - solo viaja en el CUERPO de una petición POST (nunca en la URL, que puede quedar en el
 *   historial, en registros de servidores o en la cabecera Referer);
 * - no se guarda en localStorage, sessionStorage, cookies ni analítica (no hay analítica);
 * - se normaliza y valida aquí igual que en el servidor (`gsb.normalizar_codigo_seguimiento`), de
 *   modo que un formato imposible no gasta intentos.
 *
 * La protección frente a intentos abusivos está en el servidor (límite por cliente seudonimizado y
 * límite global por minuto, error GS429). El cliente añade solo una pausa tras varios fallos.
 */
import { cabecerasClavePublica, conexionDatos } from '@/config/datos';
import { PATRON_CODIGO_PUBLICO } from '@/lib/incidencias/api';

/** Base32 de Crockford: 26 caracteres, sin I, L, O ni U (mismo patrón que el servidor). */
const PATRON = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const TIEMPO_MAXIMO_MS = 15_000;

export const ESTADOS_SEGUIMIENTO = [
  'pendiente_revision',
  'publicada',
  'documentada',
  'comunicada',
  'en_proceso',
  'solucionada',
  'rechazada',
  'duplicada',
] as const;
export type EstadoSeguimiento = (typeof ESTADOS_SEGUIMIENTO)[number];

export type ResultadoSeguimiento = {
  codigoPublico: string;
  estado: EstadoSeguimiento;
  recibidaEn: string;
  actualizadaEn: string;
  visibleEnElMapa: boolean;
};

export type RespuestaConsulta =
  { tipo: 'encontrada'; datos: ResultadoSeguimiento } | { tipo: 'no-encontrada' };

export class ErrorSeguimiento extends Error {
  constructor(
    message: string,
    readonly tipo: 'formato' | 'limite' | 'red' | 'sin-configurar' | 'respuesta',
  ) {
    super(message);
    this.name = 'ErrorSeguimiento';
  }
}

/** Misma normalización que el servidor: quita separadores, mayúsculas y O→0, I→1, L→1. */
export function normalizarCodigo(entrada: string): string | null {
  const v = entrada
    .replace(/[^0-9A-Za-z]/g, '')
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return PATRON.test(v) ? v : null;
}

/** Nombre y explicación de cada estado, en lenguaje claro. */
export const INFO_SEGUIMIENTO: Record<EstadoSeguimiento, { nombre: string; explicacion: string }> =
  {
    pendiente_revision: {
      nombre: 'Recibida, pendiente de revisión',
      explicacion:
        'La hemos recibido. El equipo de moderación la revisará antes de publicarla. Todavía no aparece en el mapa.',
    },
    publicada: {
      nombre: 'Publicada',
      explicacion: 'La hemos revisado y ya aparece en el mapa público.',
    },
    documentada: {
      nombre: 'Documentada',
      explicacion: 'Está publicada y su documentación (fotografías y datos) está completa.',
    },
    comunicada: {
      nombre: 'Comunicada al Ayuntamiento',
      explicacion: 'Vecinos por Guadarrama la ha trasladado al Ayuntamiento.',
    },
    en_proceso: {
      nombre: 'En proceso',
      explicacion: 'Consta una actuación en marcha para resolverla.',
    },
    solucionada: {
      nombre: 'Solucionada',
      explicacion: 'Se ha comprobado que el problema ya está resuelto.',
    },
    rechazada: {
      nombre: 'No publicada',
      explicacion:
        'Tras revisarla, no se ha publicado. Puede deberse a que no cumplía las normas de publicación o a que no era un problema de accesibilidad.',
    },
    duplicada: {
      nombre: 'Duplicada',
      explicacion:
        'Otra persona ya había comunicado este mismo problema. El seguimiento continúa en esa otra incidencia.',
    },
  };

const esEstado = (v: unknown): v is EstadoSeguimiento =>
  typeof v === 'string' && (ESTADOS_SEGUIMIENTO as readonly string[]).includes(v);
const esFecha = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** Valida una fila. Solo se conservan los cinco campos previstos; el resto se descarta. */
export function aResultado(fila: unknown): ResultadoSeguimiento | null {
  const f = fila as Record<string, unknown> | null;
  if (
    typeof f !== 'object' ||
    f === null ||
    typeof f.codigo_publico !== 'string' ||
    !PATRON_CODIGO_PUBLICO.test(f.codigo_publico) ||
    !esEstado(f.estado) ||
    !esFecha(f.recibida_en) ||
    !esFecha(f.actualizada_en) ||
    typeof f.visible_en_el_mapa !== 'boolean'
  ) {
    return null;
  }
  return {
    codigoPublico: f.codigo_publico,
    estado: f.estado,
    recibidaEn: f.recibida_en,
    actualizadaEn: f.actualizada_en,
    visibleEnElMapa: f.visible_en_el_mapa,
  };
}

/** Valida la respuesta de la consulta con el código privado (una fila como máximo). */
export function interpretarRespuesta(cuerpo: unknown): RespuestaConsulta {
  if (!Array.isArray(cuerpo)) {
    throw new ErrorSeguimiento('La respuesta del servidor no es válida.', 'respuesta');
  }
  if (cuerpo.length === 0) return { tipo: 'no-encontrada' };
  const datos = cuerpo.length === 1 ? aResultado(cuerpo[0]) : null;
  if (!datos) throw new ErrorSeguimiento('La respuesta del servidor no es válida.', 'respuesta');
  return { tipo: 'encontrada', datos };
}

type Conexion = { url: string; claveAnonima: string; configurada: boolean };

export async function consultarSeguimiento(
  entrada: string,
  conexion: Conexion = conexionDatos,
  fetchFn: typeof fetch = fetch,
): Promise<RespuestaConsulta> {
  const codigo = normalizarCodigo(entrada);
  if (!codigo) {
    throw new ErrorSeguimiento(
      'El código no tiene el formato correcto: son 26 letras y números, tal como se mostró al enviar la incidencia.',
      'formato',
    );
  }
  if (!conexion.configurada) {
    throw new ErrorSeguimiento(
      'La consulta todavía no está disponible. Inténtalo más tarde.',
      'sin-configurar',
    );
  }
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);
  let respuesta: Response;
  try {
    respuesta = await fetchFn(`${conexion.url}/rest/v1/rpc/consultar_seguimiento`, {
      method: 'POST',
      headers: {
        ...cabecerasClavePublica(conexion.claveAnonima),
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Content-Profile': 'api',
        'Accept-Profile': 'api',
      },
      body: JSON.stringify({ p_codigo: codigo }),
      signal: controlador.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new ErrorSeguimiento(
      'No se ha podido conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.',
      'red',
    );
  } finally {
    clearTimeout(temporizador);
  }
  if (!respuesta.ok) {
    const error = (await respuesta.json().catch(() => null)) as { code?: unknown } | null;
    if (error?.code === 'GS429' || respuesta.status === 429) {
      throw new ErrorSeguimiento(
        'Se han hecho demasiadas consultas fallidas desde esta conexión. Espera un rato antes de volver a intentarlo.',
        'limite',
      );
    }
    // Mensaje genérico: no se muestran detalles técnicos del servidor.
    throw new ErrorSeguimiento(
      'No se ha podido hacer la consulta en este momento. Inténtalo más tarde.',
      'red',
    );
  }
  return interpretarRespuesta(await respuesta.json().catch(() => null));
}
