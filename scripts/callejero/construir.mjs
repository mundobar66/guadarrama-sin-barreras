#!/usr/bin/env node
/**
 * GSB-182 · Construye `public/datos/callejero.json` a partir de la descarga de CartoCiudad
 * (`descargar-cartociudad.mjs`). Solo da formato: no añade, inventa ni mueve ninguna vía ni
 * ningún portal.
 *
 * Uso: node scripts/callejero/construir.mjs <carpeta-de-trabajo> [salida]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { leerWkt } from './descargar-cartociudad.mjs';

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'a', 'al', 'en']);
const ROMANOS = /^(?=[IVXLC]+$)M{0,3}(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;

function capitalizar(palabra, primera) {
  if (ROMANOS.test(palabra)) return palabra; // Fernando VI, Alfonso XIII
  const p = palabra.toLocaleLowerCase('es');
  if (!primera && MINUSCULAS.has(p)) return p;
  // También tras guion o apóstrofo: «Vallefresnos-El Peñón».
  return p.replace(/(^|[-'’])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('es'));
}

/**
 * «CALLE» + «CACERA (LA)» → «Calle de la Cacera»; «CARRETERA» + «CORUÑA (DE LA)» →
 * «Carretera de la Coruña»; «PLAZA» + «MAYOR» → «Plaza Mayor». El artículo que CartoCiudad
 * pone entre paréntesis al final se coloca delante del nombre.
 */
export function nombreVisible(tipo, nombre) {
  let n = String(nombre ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const m = /^(.*?)\s*\(([^)]+)\)$/.exec(n);
  let articulo = '';
  if (m) {
    n = m[1];
    articulo = m[2].trim();
  }
  const palabrasNombre = n.split(' ').map((w, i) => capitalizar(w, i === 0 && !tipo));
  let delante = '';
  if (articulo) {
    const a = articulo.split(' ').map((w) => w.toLocaleLowerCase('es'));
    // «DE LA» → «de la»; «LA» → «de la» (calle de la Cacera); «LOS» → «de los».
    const art = a.at(-1);
    const prep = a.length > 1 ? a.slice(0, -1).join(' ') : 'de';
    delante = `${prep} ${art} `;
  }
  const t = tipo ? capitalizar(String(tipo), true) : '';
  return [t, `${delante}${palabrasNombre.join(' ')}`].filter(Boolean).join(' ').trim();
}

const RAD = Math.PI / 180;
const metros = ([lng1, lat1], [lng2, lat2]) =>
  Math.hypot((lng2 - lng1) * RAD * Math.cos(((lat1 + lat2) / 2) * RAD), (lat2 - lat1) * RAD) *
  6371000;

/** Punto situado a mitad de recorrido del tramo más largo de la vía (siempre sobre la vía). */
export function puntoCentral(lineas) {
  let mejor = lineas[0];
  let largo = -1;
  for (const l of lineas) {
    let d = 0;
    for (let k = 1; k < l.length; k++) d += metros(l[k - 1], l[k]);
    if (d > largo) [mejor, largo] = [l, d];
  }
  if (mejor.length === 1 || largo <= 0) return mejor[0];
  let resto = largo / 2;
  for (let k = 1; k < mejor.length; k++) {
    const d = metros(mejor[k - 1], mejor[k]);
    if (d >= resto) {
      const f = d === 0 ? 0 : resto / d;
      return [
        mejor[k - 1][0] + (mejor[k][0] - mejor[k - 1][0]) * f,
        mejor[k - 1][1] + (mejor[k][1] - mejor[k - 1][1]) * f,
      ];
    }
    resto -= d;
  }
  return mejor.at(-1);
}

const r6 = (x) => Math.round(x * 1e6) / 1e6;
const clave = (tipo, nombre) => `${tipo ?? ''}|${nombre ?? ''}`.toUpperCase();

/** Distancia (m) de un punto [lng, lat] a una polilínea. */
function distanciaALinea(p, lineas) {
  let min = Infinity;
  const cos = Math.cos(p[1] * RAD);
  const plano = ([lng, lat]) => [lng * RAD * cos * 6371000, lat * RAD * 6371000];
  const [px, py] = plano(p);
  for (const l of lineas) {
    for (let k = 0; k < l.length; k++) {
      const [ax, ay] = plano(l[k]);
      const [bx, by] = plano(l[Math.min(k + 1, l.length - 1)]);
      const dx = bx - ax;
      const dy = by - ay;
      const t =
        dx || dy
          ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
          : 0;
      min = Math.min(min, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
    }
  }
  return min;
}

/**
 * Distancia máxima (m) entre un portal y la geometría oficial de su vía. CartoCiudad contiene
 * algunos registros de portal con el nombre de una vía que está en otro lugar del municipio
 * (p. ej. a más de 2 km): no se pueden colocar con seguridad y se descartan.
 */
export const DISTANCIA_MAXIMA_PORTAL = 150;

export function construir(vias, portales, generado) {
  // Vías con su geometría; varias pueden compartir tipo y nombre (núcleos distintos o tramos).
  const datos = vias.map((v) => ({ v, lineas: leerWkt(v.geom), portales: new Map() }));
  const porClave = new Map();
  const descartados = [];
  for (const d of datos) {
    const k = clave(d.v.tip_via, d.v.address);
    if (!porClave.has(k)) porClave.set(k, []);
    porClave.get(k).push(d);
  }
  for (const p of portales) {
    const candidatas = porClave.get(clave(p.tipo, p.via));
    if (!candidatas) continue;
    // Cada portal va a la vía homónima más cercana, y solo si está junto a ella.
    let mejor = candidatas[0];
    let dmin = Infinity;
    for (const d of candidatas) {
      const dist = distanciaALinea([p.lng, p.lat], d.lineas);
      if (dist < dmin) [mejor, dmin] = [d, dist];
    }
    if (dmin > DISTANCIA_MAXIMA_PORTAL) {
      descartados.push({ id: p.id, via: p.via, numero: p.numero, metros: Math.round(dmin) });
      continue;
    }
    // Dos registros del mismo número y letra: se conserva el más cercano a la vía.
    const kp = `${p.numero}|${p.extension ?? ''}`;
    const previo = mejor.portales.get(kp);
    if (!previo || dmin < previo.distancia) {
      if (previo)
        descartados.push({ id: previo.id, via: p.via, numero: p.numero, duplicado: true });
      mejor.portales.set(kp, { ...p, distancia: dmin });
    } else {
      descartados.push({ id: p.id, via: p.via, numero: p.numero, duplicado: true });
    }
  }
  const salida = datos.map(({ v, lineas, portales: ps }) => {
    const [lng, lat] = puntoCentral(lineas);
    const poblacion =
      String(v.poblacion ?? '')
        .split(',')[0]
        .trim() || 'Guadarrama';
    const lista = [...ps.values()]
      .map((p) => {
        const e = [p.numero, r6(p.lat), r6(p.lng)];
        if (p.extension) e.push(String(p.extension));
        return e;
      })
      .sort((a, b) => a[0] - b[0] || String(a[3] ?? '').localeCompare(String(b[3] ?? '')));
    return [nombreVisible(v.tip_via, v.address), poblacion, r6(lat), r6(lng), lista];
  });
  salida.sort((a, b) => a[0].localeCompare(b[0], 'es') || a[1].localeCompare(b[1], 'es'));
  const resultado = {
    version: 1,
    fuente: 'CartoCiudad (Instituto Geográfico Nacional / CNIG). Municipio 28068 (Guadarrama).',
    atribucion: '© Instituto Geográfico Nacional (CartoCiudad)',
    licencia: 'CC BY 4.0',
    generado,
    vias: salida,
  };
  // Informativo para el resumen de la consola; no se publica en el JSON.
  Object.defineProperty(resultado, 'descartados', { value: descartados, enumerable: false });
  return resultado;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [carpeta, destino = 'public/datos/callejero.json'] = process.argv.slice(2);
  const vias = JSON.parse(readFileSync(join(carpeta, 'vias.json'), 'utf8'));
  const portales = JSON.parse(readFileSync(join(carpeta, 'portales.json'), 'utf8'));
  const c = construir(vias, portales, new Date().toISOString().slice(0, 10));
  writeFileSync(destino, JSON.stringify(c));
  const nPortales = c.vias.reduce((s, v) => s + v[4].length, 0);
  const conPortales = c.vias.filter((v) => v[4].length > 0).length;
  console.log(
    `${destino}: ${c.vias.length} vías (${conPortales} con portales), ${nPortales} portales`,
  );
  const lejos = c.descartados.filter((d) => !d.duplicado);
  console.log(
    `descartados: ${lejos.length} a más de ${DISTANCIA_MAXIMA_PORTAL} m de su vía; ` +
      `${c.descartados.length - lejos.length} registros repetidos del mismo portal`,
  );
  for (const d of lejos) console.log(`  · ${d.via} ${d.numero} (${d.id}): ${d.metros} m`);
}
