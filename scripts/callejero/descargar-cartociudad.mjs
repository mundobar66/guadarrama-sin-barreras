#!/usr/bin/env node
/**
 * GSB-182 · Descarga el callejero OFICIAL de Guadarrama (municipio INE 28068) desde CartoCiudad
 * (Instituto Geográfico Nacional / CNIG), para generar después el callejero estático que publica
 * la propia web (`public/datos/callejero.json`). La web NUNCA consulta CartoCiudad: lo que
 * escribe el vecino no sale de su navegador.
 *
 * Uso (desde un equipo con acceso a www.cartociudad.es):
 *   NODE_USE_ENV_PROXY=1 node scripts/callejero/descargar-cartociudad.mjs <carpeta-de-trabajo> [vias|portales|huecos]
 *
 * Etapas (cada una guarda su resultado en la carpeta y la siguiente lo reutiliza):
 *   vias      find?type=callejero recorriendo los identificadores 28068 0000001…0001500
 *             → vias.json (respuestas en bruto; solo muniCode 28068).
 *   portales  reverseGeocode?type=portal cada ~20 m a lo largo de cada vía → portales.json.
 *   huecos    para cada vía, los números que faltan entre 1 y el mayor encontrado se consultan
 *             con candidates; SOLO se aceptan si la respuesta es un portal con ESE número en
 *             ESA vía y municipio → se añaden a portales.json.
 * No se inventa nada: todo dato procede de una respuesta de CartoCiudad.
 * Licencia de los datos: CC BY 4.0 (© Instituto Geográfico Nacional / CartoCiudad).
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://www.cartociudad.es/geocoder/api/geocoder';
const MUNICIPIO = '28068';
const CONCURRENCIA = 3;
const PASO_METROS = 20;

const [carpeta = '', soloEtapa] = process.argv.slice(2);
const ruta = (n) => join(carpeta, n);
const leer = (n) => JSON.parse(readFileSync(ruta(n), 'utf8'));
const guardar = (n, d) => writeFileSync(ruta(n), JSON.stringify(d));

async function pedir(url) {
  for (let intento = 0; intento < 4; intento++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      const t = (await r.text()).trim();
      return t ? JSON.parse(t) : null;
    } catch {
      await new Promise((ok) => setTimeout(ok, 1500 * (intento + 1)));
    }
  }
  return null;
}

/** Ejecuta `tarea` sobre cada elemento con concurrencia limitada, mostrando el avance. */
async function enParalelo(lista, tarea, etiqueta) {
  let i = 0;
  let hechos = 0;
  const trabajador = async () => {
    while (i < lista.length) {
      const el = lista[i++];
      await tarea(el);
      if (++hechos % 250 === 0) console.log(`${etiqueta}: ${hechos}/${lista.length}`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCIA }, trabajador));
}

/** WKT (LINESTRING o MULTILINESTRING) → lista de líneas [[lng, lat], …]. */
export function leerWkt(wkt) {
  return wkt
    .replace(/^\s*\w+\s*/, '')
    .replace(/^\(+|\)+$/g, '')
    .split(/\)\s*,\s*\(/)
    .map((p) => p.split(',').map((c) => c.trim().split(/\s+/).map(Number)));
}

const RAD = Math.PI / 180;
function metros([lng1, lat1], [lng2, lat2]) {
  const x = (lng2 - lng1) * RAD * Math.cos(((lat1 + lat2) / 2) * RAD);
  const y = (lat2 - lat1) * RAD;
  return Math.hypot(x, y) * 6371000;
}

/** Puntos cada `paso` metros a lo largo de las líneas (incluidos los extremos). */
function muestrear(lineas, paso) {
  const puntos = [];
  for (const l of lineas) {
    puntos.push(l[0]);
    let resto = 0;
    for (let k = 1; k < l.length; k++) {
      const d = metros(l[k - 1], l[k]);
      let t = paso - resto;
      while (t <= d) {
        const f = t / d;
        puntos.push([
          l[k - 1][0] + (l[k][0] - l[k - 1][0]) * f,
          l[k - 1][1] + (l[k][1] - l[k - 1][1]) * f,
        ]);
        t += paso;
      }
      resto = (resto + d) % paso;
    }
    puntos.push(l.at(-1));
  }
  return puntos;
}

const clave = (tipo, nombre) => `${tipo ?? ''}|${nombre ?? ''}`.toUpperCase();

async function etapaVias() {
  const ids = Array.from(
    { length: 1500 },
    (_, i) => `${MUNICIPIO}${String(i + 1).padStart(7, '0')}`,
  );
  const vias = [];
  await enParalelo(
    ids,
    async (id) => {
      const x = await pedir(`${API}/find?id=${id}&type=callejero`);
      if (x?.address && x.muniCode === MUNICIPIO && x.geom) vias.push(x);
    },
    'vías',
  );
  vias.sort((a, b) => a.id.localeCompare(b.id));
  guardar('vias.json', vias);
  console.log(`vías de ${MUNICIPIO}: ${vias.length}`);
}

function anadirPortal(portales, x, viasPorClave) {
  if (x?.type !== 'portal' || x.muniCode !== MUNICIPIO) return false;
  if (!Number.isInteger(x.portalNumber) || x.portalNumber <= 0) return false;
  if (!viasPorClave.has(clave(x.tip_via, x.address))) return false;
  if (portales.has(x.id)) return false;
  portales.set(x.id, {
    id: x.id,
    tipo: x.tip_via,
    via: x.address,
    numero: x.portalNumber,
    extension: x.extension ?? null,
    lat: x.lat,
    lng: x.lng,
  });
  return true;
}

async function etapaPortales() {
  const vias = leer('vias.json');
  const viasPorClave = new Map(vias.map((v) => [clave(v.tip_via, v.address), v]));
  const portales = new Map(
    existsSync(ruta('portales.json')) ? leer('portales.json').map((p) => [p.id, p]) : [],
  );
  const puntos = vias.flatMap((v) => muestrear(leerWkt(v.geom), PASO_METROS));
  console.log(`puntos de muestreo: ${puntos.length}`);
  await enParalelo(
    puntos,
    async ([lng, lat]) => {
      const x = await pedir(
        `${API}/reverseGeocode?lon=${lng.toFixed(6)}&lat=${lat.toFixed(6)}&type=portal`,
      );
      anadirPortal(portales, x, viasPorClave);
    },
    'muestreo',
  );
  guardar('portales.json', [...portales.values()]);
  console.log(`portales tras el muestreo: ${portales.size}`);
}

async function etapaHuecos() {
  const vias = leer('vias.json');
  const viasPorClave = new Map(vias.map((v) => [clave(v.tip_via, v.address), v]));
  const portales = new Map(leer('portales.json').map((p) => [p.id, p]));
  const porVia = new Map();
  for (const p of portales.values()) {
    const k = clave(p.tipo, p.via);
    if (!porVia.has(k)) porVia.set(k, new Set());
    porVia.get(k).add(p.numero);
  }
  const consultas = [];
  for (const [k, nums] of porVia) {
    const max = Math.max(...nums);
    const [tipo, nombre] = k.split('|');
    for (let n = 1; n <= max; n++) if (!nums.has(n)) consultas.push({ tipo, nombre, n });
  }
  console.log(`huecos que consultar: ${consultas.length}`);
  let nuevos = 0;
  await enParalelo(
    consultas,
    async ({ tipo, nombre, n }) => {
      const q = encodeURIComponent(`${tipo} ${nombre} ${n}, Guadarrama`);
      const lista = await pedir(`${API}/candidates?q=${q}&limit=3`);
      for (const x of Array.isArray(lista) ? lista : []) {
        // candidates devuelve la dirección como «CALLE NOMBRE N, Población»: se compara con la vía.
        if (x?.type !== 'portal' || x.portalNumber !== n || x.tip_via !== tipo) continue;
        const via = String(x.address ?? '')
          .replace(/,.*$/, '')
          .replace(new RegExp(`^${tipo}\\s+`), '')
          .replace(/\s+\d+\s*\w?$/, '')
          .trim();
        if (via.toUpperCase() !== nombre) continue;
        if (anadirPortal(portales, { ...x, address: via }, viasPorClave)) nuevos++;
      }
    },
    'huecos',
  );
  guardar('portales.json', [...portales.values()]);
  console.log(`portales añadidos al rellenar huecos: ${nuevos}; total: ${portales.size}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!carpeta) {
    console.error(
      'Uso: node scripts/callejero/descargar-cartociudad.mjs <carpeta> [vias|portales|huecos]',
    );
    process.exit(2);
  }
  mkdirSync(carpeta, { recursive: true });
  if (!soloEtapa || soloEtapa === 'vias') await etapaVias();
  if (!soloEtapa || soloEtapa === 'portales') await etapaPortales();
  if (!soloEtapa || soloEtapa === 'huecos') await etapaHuecos();
}
