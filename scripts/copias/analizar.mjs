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

/** Valida una ruta de Storage antes de usarla para leer o escribir en disco. */
function rutaSegura(ruta) {
  if (!RUTA.test(ruta) || ruta.split('/').includes('..') || ruta.startsWith('/')) {
    throw new Error('Ruta de foto no válida en la copia');
  }
  return ruta;
}

/**
 * Archivos que la copia DEBE contener según `gsb.fotos` (GSB-124):
 *   · `cuarentena`: el original de TODAS las fotos (`ruta_cuarentena`), también las aprobadas;
 *   · `publicas`: la copia publicada de las fotos aprobadas (`ruta_publica`).
 */
export function fotosEsperadas(sql) {
  const lineas = sql.split('\n');
  const i = lineas.findIndex((l) => /^COPY gsb\.fotos \(.*\) FROM stdin;$/.test(l));
  if (i < 0) return { cuarentena: [], publicas: [] };
  const columnas = /\((.*)\)/.exec(lineas[i])[1].split(', ');
  const cEstado = columnas.indexOf('estado_moderacion');
  const cPublica = columnas.indexOf('ruta_publica');
  const cCuarentena = columnas.indexOf('ruta_cuarentena');
  if (cEstado < 0 || cPublica < 0 || cCuarentena < 0)
    throw new Error('gsb.fotos sin las columnas esperadas');
  const cuarentena = [];
  const publicas = [];
  for (let j = i + 1; j < lineas.length && lineas[j] !== '\\.'; j++) {
    const v = lineas[j].split('\t');
    cuarentena.push(rutaSegura(v[cCuarentena]));
    const ruta = v[cPublica];
    if (v[cEstado] === 'aprobada' && ruta && ruta !== '\\N') publicas.push(rutaSegura(ruta));
  }
  return { cuarentena, publicas };
}

/** Compatibilidad: rutas de las fotos publicadas. */
export function rutasFotosPublicas(sql) {
  return fotosEsperadas(sql).publicas;
}

/** Rutas esperadas que no están en el conjunto de archivos presentes. */
export function fotosQueFaltan(esperadas, presentes) {
  const hay = new Set(presentes);
  return esperadas.filter((r) => !hay.has(r));
}

/**
 * Compara los archivos de un paquete con su manifiesto (ruta → SHA-256). Devuelve las
 * discrepancias: archivos que faltan, que sobran o con un resumen distinto.
 */
export function comprobarManifiesto(esperado, obtenido) {
  const problemas = [];
  for (const [ruta, sha] of Object.entries(esperado)) {
    if (!(ruta in obtenido)) problemas.push(`falta ${ruta}`);
    else if (obtenido[ruta] !== sha) problemas.push(`resumen distinto en ${ruta}`);
  }
  for (const ruta of Object.keys(obtenido))
    if (!(ruta in esperado)) problemas.push(`sobra ${ruta}`);
  return problemas;
}

/**
 * Limpia un mensaje de error de PostgreSQL, pg_restore, gpg o aws antes de mostrarlo en el
 * registro de GitHub Actions (GSB-124): sin URL de conexión, sin las líneas DETAIL/CONTEXT/QUERY
 * (que pueden contener filas completas), sin valores entre comillas simples y sin correos.
 * Conserva los nombres de objetos ("tabla", "restricción") para poder diagnosticar.
 */
export function sanear(texto) {
  return String(texto ?? '')
    .split('\n')
    .filter((l) => !/(DETAIL|CONTEXT|QUERY|HINT|LINE \d+|detail:|Key \()/i.test(l))
    .filter((l) => !/^\s*\^\s*$/.test(l))
    .map((l) =>
      l
        .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '<url>')
        .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g, '<correo>')
        .replace(/'[^']*'/g, "'…'")
        .replace(/"([^"]*)"/g, (m, dentro) => (/^[a-z_][a-z0-9_.]*$/.test(dentro) ? m : '"…"')),
    )
    .join('\n')
    .trim()
    .slice(0, 500);
}

/** Compara dos recuentos; devuelve la lista de diferencias (vacía si coinciden). */
export function diferencias(esperado, obtenido) {
  const tablas = new Set([...Object.keys(esperado), ...Object.keys(obtenido)]);
  return [...tablas]
    .sort()
    .filter((t) => (esperado[t] ?? 0) !== (obtenido[t] ?? 0))
    .map((t) => `${t}: copia ${esperado[t] ?? 0}, restaurado ${obtenido[t] ?? 0}`);
}
