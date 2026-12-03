import { conexionDatos } from '@/config/datos';
import { LIMITES_MUNICIPIO } from './catalogos';
import {
  ESTADOS_PUBLICOS,
  PERFILES,
  type ActuacionPublica,
  type CambioEstado,
  type DetalleIncidencia,
  type EstadoPublico,
  type FotoPublica,
  type IncidenciaPublica,
  type Perfil,
} from './tipos';

/** Error mostrable al público (sin detalles técnicos). */
export class ErrorDatos extends Error {
  constructor(
    message: string,
    readonly tipo: 'sin-configurar' | 'red' | 'respuesta',
  ) {
    super(message);
    this.name = 'ErrorDatos';
  }
}

export const PATRON_CODIGO_PUBLICO = /^GSB-\d{4}-\d{6}$/;
const TAMANO_PAGINA = 200; // máximo que admite api.incidencias_publicas
const MAX_PAGINAS = 10; // tope de seguridad: 2000 incidencias por carga
const TIEMPO_MAXIMO_MS = 15_000;

type Conexion = { url: string; claveAnonima: string; configurada: boolean };

/** Llama a una función RPC del esquema `api` mediante PostgREST. */
export async function llamarRpc(
  funcion: string,
  parametros: Record<string, unknown>,
  conexion: Conexion = conexionDatos,
  fetchFn: typeof fetch = fetch,
): Promise<unknown> {
  if (!conexion.configurada) {
    throw new ErrorDatos(
      'La conexión con los datos todavía no está configurada.',
      'sin-configurar',
    );
  }
  if (!/^[a-z_]+$/.test(funcion)) throw new Error(`Nombre de función no válido: ${funcion}`);
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);
  let respuesta: Response;
  try {
    respuesta = await fetchFn(`${conexion.url}/rest/v1/rpc/${funcion}`, {
      method: 'POST',
      headers: {
        apikey: conexion.claveAnonima,
        Authorization: `Bearer ${conexion.claveAnonima}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Content-Profile': 'api',
        'Accept-Profile': 'api',
      },
      body: JSON.stringify(parametros),
      signal: controlador.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new ErrorDatos('No se ha podido conectar con el servidor de datos.', 'red');
  } finally {
    clearTimeout(temporizador);
  }
  if (!respuesta.ok) {
    throw new ErrorDatos(
      `El servidor de datos ha respondido con un error (${respuesta.status}).`,
      'red',
    );
  }
  try {
    return await respuesta.json();
  } catch {
    throw new ErrorDatos('La respuesta del servidor de datos no es válida.', 'respuesta');
  }
}

// ---------------------------------------------------------------------------
// Validación de respuestas: todo lo que no cumple el formato se descarta.
// ---------------------------------------------------------------------------
type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const texto = (v: unknown, max = 5000): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.slice(0, max) : null;
const fecha = (v: unknown): string | null =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null;
const numero = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const esEstado = (v: unknown): v is EstadoPublico =>
  typeof v === 'string' && (ESTADOS_PUBLICOS as readonly string[]).includes(v);
const esPerfil = (v: unknown): v is Perfil =>
  typeof v === 'string' && (PERFILES as readonly string[]).includes(v);
const listaTextos = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string' && /^[a-z0-9-]{1,60}$/.test(x))
    : [];

export function dentroDelMunicipio(lat: number, lng: number): boolean {
  const l = LIMITES_MUNICIPIO;
  return lat >= l.latMin && lat <= l.latMax && lng >= l.lngMin && lng <= l.lngMax;
}

export function validarIncidencia(v: unknown): IncidenciaPublica | null {
  if (!esObjeto(v)) return null;
  const codigo = texto(v.codigo_publico, 20);
  const titulo = texto(v.titulo, 200);
  const lat = numero(v.lat);
  const lng = numero(v.lng);
  if (!codigo || !PATRON_CODIGO_PUBLICO.test(codigo) || !titulo) return null;
  if (lat === null || lng === null || !dentroDelMunicipio(lat, lng)) return null;
  if (!esEstado(v.estado)) return null;
  return {
    codigo,
    titulo,
    descripcion: texto(v.descripcion) ?? '',
    lat,
    lng,
    referenciaLugar: texto(v.referencia_lugar, 300),
    estado: v.estado,
    categorias: listaTextos(v.categorias),
    perfiles: Array.isArray(v.perfiles_afectados) ? v.perfiles_afectados.filter(esPerfil) : [],
    publicadaEn: fecha(v.publicada_en),
    actualizadaEn: fecha(v.actualizada_en),
    solucionadaEn: fecha(v.solucionada_en),
    notaPublica: texto(v.nota_publica, 2000),
  };
}

/** URL pública de una foto aprobada. Solo rutas simples dentro del bucket `fotos-publicas`. */
export function urlFotoPublica(ruta: string, conexion: Conexion = conexionDatos): string | null {
  if (!conexion.configurada) return null;
  if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*$/.test(ruta) || ruta.split('/').includes('..')) {
    return null;
  }
  const segmentos = ruta.split('/').map(encodeURIComponent).join('/');
  return `${conexion.url}/storage/v1/object/public/fotos-publicas/${segmentos}`;
}

export function validarDetalle(
  v: unknown,
  conexion: Conexion = conexionDatos,
): DetalleIncidencia | null {
  const base = validarIncidencia(v);
  if (!base || !esObjeto(v)) return null;
  const fotos: FotoPublica[] = [];
  for (const f of Array.isArray(v.fotos) ? v.fotos : []) {
    if (!esObjeto(f) || (f.tipo !== 'antes' && f.tipo !== 'despues')) continue;
    const ruta = texto(f.ruta, 500);
    const alt = texto(f.texto_alternativo, 500);
    const url = ruta ? urlFotoPublica(ruta, conexion) : null;
    if (url && alt) fotos.push({ tipo: f.tipo, url, textoAlternativo: alt });
  }
  const actuaciones: ActuacionPublica[] = [];
  for (const a of Array.isArray(v.actuaciones) ? v.actuaciones : []) {
    if (!esObjeto(a) || (a.autor !== 'vxg' && a.autor !== 'ayuntamiento')) continue;
    const descripcion = texto(a.descripcion, 2000);
    const f = fecha(a.fecha);
    if (!descripcion || !f) continue;
    actuaciones.push({
      autor: a.autor,
      descripcion,
      fecha: f,
      acreditada: a.autor === 'ayuntamiento' && a.acreditada === true,
    });
  }
  const historial: CambioEstado[] = [];
  for (const h of Array.isArray(v.historial) ? v.historial : []) {
    if (esObjeto(h) && esEstado(h.estado) && fecha(h.fecha)) {
      historial.push({ estado: h.estado, fecha: h.fecha as string });
    }
  }
  return { ...base, fotos, actuaciones, historial };
}

/** Carga todas las incidencias públicas (paginando hasta un máximo de seguridad). */
export async function obtenerIncidenciasPublicas(
  conexion: Conexion = conexionDatos,
  fetchFn: typeof fetch = fetch,
): Promise<{ incidencias: IncidenciaPublica[]; descartadas: number; truncado: boolean }> {
  const incidencias: IncidenciaPublica[] = [];
  const vistos = new Set<string>();
  let descartadas = 0;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const filas = await llamarRpc(
      'incidencias_publicas',
      { p_limite: TAMANO_PAGINA, p_desplazamiento: pagina * TAMANO_PAGINA },
      conexion,
      fetchFn,
    );
    if (!Array.isArray(filas))
      throw new ErrorDatos('La respuesta del servidor de datos no es válida.', 'respuesta');
    for (const fila of filas) {
      const inc = validarIncidencia(fila);
      if (inc && !vistos.has(inc.codigo)) {
        vistos.add(inc.codigo);
        incidencias.push(inc);
      } else descartadas++;
    }
    if (filas.length < TAMANO_PAGINA) return { incidencias, descartadas, truncado: false };
  }
  return { incidencias, descartadas, truncado: true };
}

/** Ficha pública de una incidencia. Devuelve null si no existe o no es pública. */
export async function obtenerIncidencia(
  codigo: string,
  conexion: Conexion = conexionDatos,
  fetchFn: typeof fetch = fetch,
): Promise<DetalleIncidencia | null> {
  const normalizado = codigo.trim().toUpperCase();
  if (!PATRON_CODIGO_PUBLICO.test(normalizado)) return null;
  const respuesta = await llamarRpc(
    'incidencia_publica',
    { p_codigo: normalizado },
    conexion,
    fetchFn,
  );
  if (respuesta === null) return null;
  return validarDetalle(respuesta, conexion);
}
