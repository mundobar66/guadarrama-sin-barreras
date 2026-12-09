/**
 * Callejero estático de Guadarrama (GSB-182).
 *
 * Los datos proceden de CartoCiudad (© Instituto Geográfico Nacional, CC BY 4.0) y se generan con
 * `scripts/callejero/` en `public/datos/callejero.json`, que se sirve desde esta misma web. La
 * búsqueda se hace por completo en el navegador: lo que escribe el vecino no sale de su equipo.
 */
import { dentroDeGuadarrama } from './envio';

/** [número, lat, lng, extensión?] */
export type Portal = [number, number, number, string?];
/** [nombre visible, población, lat, lng, portales] — lat/lng: punto central de la vía. */
export type Via = [string, string, number, number, Portal[]];

export type Callejero = {
  version: number;
  fuente: string;
  atribucion: string;
  licencia: string;
  generado: string;
  vias: Via[];
};

export type Sugerencia = {
  /** Texto que se muestra y se copia al buscador: «Calle Alfonso Senra, 12». */
  etiqueta: string;
  poblacion: string;
  lat: number;
  lng: number;
  /** `portal`: número exacto; `via`: punto central de la calle. */
  precision: 'portal' | 'via';
  /** Si se buscó un número que no figura en el callejero. */
  numeroNoEncontrado?: string;
};

/** Minúsculas, sin tildes ni signos: «Cañada (La)» → «canada la». */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/º|ª/g, ' ')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

/** Abreviaturas habituales del tipo de vía. */
const ABREVIATURAS: Record<string, string> = {
  c: 'calle',
  cl: 'calle',
  cll: 'calle',
  av: 'avenida',
  avd: 'avenida',
  avda: 'avenida',
  pza: 'plaza',
  pl: 'plaza',
  plz: 'plaza',
  ctra: 'carretera',
  cra: 'carretera',
  p: 'paseo',
  po: 'paseo',
  pso: 'paseo',
  urb: 'urbanizacion',
  trva: 'travesia',
  trav: 'travesia',
  cno: 'camino',
};

/** Tipos de vía: no cuentan para saber si el nombre «empieza» por lo escrito. */
const TIPOS = new Set([...Object.values(ABREVIATURAS), 'poligono', 'sendero', 'glorieta']);

/** Palabras que no ayudan a distinguir una calle de otra. */
const VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'a', 'en', 'n', 'no', 'num']);

type Consulta = { palabras: string[]; numero: number | null; extension: string };

export function analizarConsulta(texto: string): Consulta {
  let tokens = normalizar(texto).split(' ').filter(Boolean);
  let numero: number | null = null;
  let extension = '';
  // El número de portal es el último elemento numérico («Alfonso Senra 12», «… 12 b»).
  for (let i = tokens.length - 1; i >= 0; i--) {
    const m = /^(\d{1,4})([a-z]?)$/.exec(tokens[i]!);
    if (m && i > 0) {
      numero = Number(m[1]);
      extension = m[2] ?? '';
      if (!extension && tokens[i + 1] && /^[a-z]$/.test(tokens[i + 1]!)) {
        extension = tokens[i + 1]!;
        tokens.splice(i + 1, 1);
      }
      tokens.splice(i, 1);
      break;
    }
  }
  tokens = tokens.map((t) => ABREVIATURAS[t] ?? t).filter((t) => !VACIAS.has(t));
  return { palabras: tokens, numero, extension };
}

type Indice = { via: Via; palabras: string[]; nombre: string };

const indices = new WeakMap<Callejero, Indice[]>();

function indice(c: Callejero): Indice[] {
  let i = indices.get(c);
  if (!i) {
    i = c.vias.map((via) => ({
      via,
      nombre: normalizar(via[0]),
      palabras: normalizar(`${via[0]} ${via[1]}`).split(' '),
    }));
    indices.set(c, i);
  }
  return i;
}

/**
 * Sugerencias para lo escrito (máx. `limite`). Cada palabra debe ser el comienzo de alguna
 * palabra del nombre de la vía o de su población. Si se escribe un número de portal y existe,
 * se sugiere el portal; si no, la calle (indicándolo).
 */
export function buscar(c: Callejero, texto: string, limite = 8): Sugerencia[] {
  const { palabras, numero, extension } = analizarConsulta(texto);
  if (palabras.length === 0 || palabras.join('').length < 2) return [];
  const candidatas: { i: Indice; puntos: number }[] = [];
  for (const i of indice(c)) {
    let puntos = 0;
    let ok = true;
    for (const p of palabras) {
      const pos = i.palabras.findIndex((w) => w.startsWith(p));
      if (pos < 0) {
        ok = false;
        break;
      }
      puntos += i.palabras[pos] === p ? 3 : 1;
    }
    if (!ok) continue;
    // Más relevante si el nombre (sin el tipo de vía) empieza por la primera palabra escrita.
    const primera = palabras.find((p) => !TIPOS.has(p));
    const inicioNombre = i.nombre.split(' ').find((w) => !TIPOS.has(w) && !VACIAS.has(w));
    if (primera && inicioNombre?.startsWith(primera)) puntos += 2;
    candidatas.push({ i, puntos });
  }
  candidatas.sort(
    (a, b) =>
      b.puntos - a.puntos ||
      a.i.nombre.localeCompare(b.i.nombre, 'es') ||
      a.i.via[1].localeCompare(b.i.via[1], 'es'),
  );
  const res: Sugerencia[] = [];
  for (const { i } of candidatas.slice(0, limite)) {
    const [nombre, poblacion, lat, lng, portales] = i.via;
    if (numero !== null) {
      const exacto =
        portales.find((p) => p[0] === numero && (p[3] ?? '').toLowerCase() === extension) ??
        (extension ? undefined : portales.find((p) => p[0] === numero));
      if (exacto) {
        const ext = exacto[3] ? ` ${exacto[3].toUpperCase()}` : '';
        res.push({
          etiqueta: `${nombre}, ${exacto[0]}${ext}`,
          poblacion,
          lat: exacto[1],
          lng: exacto[2],
          precision: 'portal',
        });
        continue;
      }
      res.push({
        etiqueta: nombre,
        poblacion,
        lat,
        lng,
        precision: 'via',
        numeroNoEncontrado: `${numero}${extension ? ` ${extension.toUpperCase()}` : ''}`,
      });
      continue;
    }
    res.push({ etiqueta: nombre, poblacion, lat, lng, precision: 'via' });
  }
  return res.filter((s) => dentroDeGuadarrama(s.lat, s.lng));
}

const RAD = Math.PI / 180;
/** Distancia aproximada en metros (suficiente a escala municipal). */
export function distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const x = (lng2 - lng1) * RAD * Math.cos(((lat1 + lat2) / 2) * RAD);
  const y = (lat2 - lat1) * RAD;
  return Math.hypot(x, y) * 6371000;
}

/**
 * Portal del callejero más cercano a un punto (para que el vecino compruebe dónde ha puesto la
 * marca). Devuelve `null` si no hay ninguno a menos de `maximo` metros.
 */
/**
 * Distancia aproximada para el texto del portal más cercano (P-49, GSB-186): por debajo de 5 m se
 * dice «a menos de 5 m» en lugar de «a unos 1 m».
 */
export function textoDistancia(metros: number): string {
  return metros < 5 ? 'a menos de 5 m' : `a unos ${Math.round(metros)} m`;
}

export function portalCercano(
  c: Callejero,
  lat: number,
  lng: number,
  maximo = 80,
): { etiqueta: string; metros: number } | null {
  let mejor: { etiqueta: string; metros: number } | null = null;
  for (const [nombre, , , , portales] of c.vias) {
    for (const [n, plat, plng, ext] of portales) {
      const d = distanciaMetros(lat, lng, plat, plng);
      if (d <= maximo && (!mejor || d < mejor.metros)) {
        mejor = { etiqueta: `${nombre}, ${n}${ext ? ` ${ext.toUpperCase()}` : ''}`, metros: d };
      }
    }
  }
  return mejor;
}

let pendiente: Promise<Callejero> | null = null;

/** Descarga (una sola vez) el callejero estático desde esta misma web. */
export function cargarCallejero(url: string): Promise<Callejero> {
  if (!pendiente) {
    pendiente = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Callejero>;
      })
      .catch((e: unknown) => {
        pendiente = null;
        throw e;
      });
  }
  return pendiente;
}
