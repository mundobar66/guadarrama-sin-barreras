/**
 * Análisis del SQL de datos que genera `pg_restore --data-only -f` (copias de seguridad, GSB-106).
 * Funciones puras, probadas en tests/unit/copias.test.ts.
 */

/** Cuenta las filas de cada bloque `COPY esquema.tabla (...) FROM stdin;` … `\.`. */
export function contarFilas(sql) {
  const filas = {};
  let tabla = null;
  for (const linea of sql.split('\n')) {
    if (tabla) {
      if (linea === '\\.') tabla = null;
      else filas[tabla] += 1;
      continue;
    }
    const m = /^COPY ([a-z_]+\.[a-z_]+) \(.*\) FROM stdin;$/.exec(linea);
    if (m) {
      tabla = m[1];
      filas[tabla] = 0;
    }
  }
  if (tabla) throw new Error(`Bloque COPY sin terminar: ${tabla}`);
  return filas;
}

const RUTA = /^[A-Za-z0-9/_.-]+$/;

/** Rutas en `fotos-publicas` de las fotos aprobadas (columna `ruta_publica` de gsb.fotos). */
export function rutasFotosPublicas(sql) {
  const lineas = sql.split('\n');
  const i = lineas.findIndex((l) => /^COPY gsb\.fotos \(.*\) FROM stdin;$/.test(l));
  if (i < 0) return [];
  const columnas = /\((.*)\)/.exec(lineas[i])[1].split(', ');
  const cEstado = columnas.indexOf('estado_moderacion');
  const cRuta = columnas.indexOf('ruta_publica');
  if (cEstado < 0 || cRuta < 0) throw new Error('gsb.fotos sin las columnas esperadas');
  const rutas = [];
  for (let j = i + 1; j < lineas.length && lineas[j] !== '\\.'; j++) {
    const v = lineas[j].split('\t');
    const ruta = v[cRuta];
    if (v[cEstado] === 'aprobada' && ruta && ruta !== '\\N') {
      // Defensa: nunca se usa una ruta con caracteres inesperados (.. incluido) para escribir.
      if (!RUTA.test(ruta) || ruta.split('/').includes('..')) {
        throw new Error('Ruta de foto no válida en la copia');
      }
      rutas.push(ruta);
    }
  }
  return rutas;
}

/** Compara dos recuentos; devuelve la lista de diferencias (vacía si coinciden). */
export function diferencias(esperado, obtenido) {
  const tablas = new Set([...Object.keys(esperado), ...Object.keys(obtenido)]);
  return [...tablas]
    .sort()
    .filter((t) => (esperado[t] ?? 0) !== (obtenido[t] ?? 0))
    .map((t) => `${t}: copia ${esperado[t] ?? 0}, restaurado ${obtenido[t] ?? 0}`);
}
