/**
 * Funciones puras de las copias de seguridad cifradas en origen (GSB-139, propuesta D de GSB-132).
 * Probadas en tests/unit/copias.test.ts. Ninguna necesita la clave privada.
 */

export const FORMATO = 'gsb-copia-3';
export const BUCKETS = ['fotos-cuarentena', 'fotos-publicas'];
const ID_FOTO = /^[0-9a-f]{64}$/;
const CLAVE_ID = /^[0-9A-F]{16}$/;
const TABLA = /^gsb\.[a-z_][a-z0-9_]*$/;

/** Nombre del archivo de una parte de una tabla dentro del paquete. */
export const nombreParte = (tabla, parte) => `datos/${tabla}.${String(parte).padStart(4, '0')}.pgp`;
/** Nombre del archivo de una fotografía cifrada dentro del paquete (huella opaca, sin ruta). */
export const nombreFoto = (bucket, id) => `fotos/${bucket}/${id}.pgp`;

/** Entero de 32 bits sin signo, big-endian (sin desbordar a negativo). */
const u32 = (b, i) => b[i] * 2 ** 24 + b[i + 1] * 2 ** 16 + b[i + 2] * 2 ** 8 + b[i + 3];

/** Cabecera de un paquete OpenPGP (RFC 4880 §4.2): etiqueta y cuerpo, formatos antiguo y nuevo. */
function paquete(b, i) {
  const ctb = b[i];
  if (ctb === undefined || (ctb & 0x80) === 0) throw new Error('no es un mensaje OpenPGP');
  if (ctb & 0x40) {
    const etiqueta = ctb & 0x3f;
    const l1 = b[i + 1];
    if (l1 === undefined) throw new Error('mensaje OpenPGP truncado');
    if (l1 < 192) return { etiqueta, inicio: i + 2, largo: l1 };
    if (l1 < 224) return { etiqueta, inicio: i + 3, largo: ((l1 - 192) << 8) + b[i + 2] + 192 };
    if (l1 === 255) return { etiqueta, inicio: i + 6, largo: u32(b, i + 2) };
    return { etiqueta, inicio: i + 2, largo: 1 << (l1 & 0x1f), parcial: true };
  }
  const etiqueta = (ctb >> 2) & 0x0f;
  const tipo = ctb & 3;
  if (tipo === 0) return { etiqueta, inicio: i + 2, largo: b[i + 1] };
  if (tipo === 1) return { etiqueta, inicio: i + 3, largo: (b[i + 1] << 8) | b[i + 2] };
  if (tipo === 2) return { etiqueta, inicio: i + 5, largo: u32(b, i + 1) };
  return { etiqueta, inicio: i + 1, largo: b.length - i - 1 };
}

/**
 * Comprueba, SIN la clave privada, que un archivo es un mensaje OpenPGP cifrado con clave pública
 * RSA y protegido contra manipulación: un paquete PKESK v3 (etiqueta 1) seguido del paquete de datos
 * cifrados con verificación de integridad (SEIPD, etiqueta 18). Devuelve el identificador de la
 * (sub)clave de destino, en mayúsculas.
 */
export function inspeccionarPgp(datos) {
  const b = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  const p1 = paquete(b, 0);
  if (p1.etiqueta !== 1) throw new Error('el mensaje no está cifrado con clave pública');
  const cuerpo = b.subarray(p1.inicio, p1.inicio + p1.largo);
  if (cuerpo.length < 10 || cuerpo[0] !== 3)
    throw new Error('paquete de clave de sesión no admitido');
  const claveId = Buffer.from(cuerpo.subarray(1, 9)).toString('hex').toUpperCase();
  const algoritmo = cuerpo[9];
  if (algoritmo !== 1 && algoritmo !== 2) throw new Error('algoritmo de clave pública no RSA');
  const p2 = paquete(b, p1.inicio + p1.largo);
  if (p2.etiqueta !== 18) throw new Error('el mensaje no tiene protección de integridad (SEIPD)');
  if (!p2.parcial && p2.inicio + p2.largo !== b.length)
    throw new Error('mensaje OpenPGP truncado o con datos de más');
  return { claveId, algoritmo };
}

const RUTA = /^[A-Za-z0-9/_.-]+$/;
/** Valida una ruta de Storage antes de usarla para escribir en disco (restauración). */
export function rutaSegura(ruta) {
  if (
    typeof ruta !== 'string' ||
    !RUTA.test(ruta) ||
    ruta.split('/').includes('..') ||
    ruta.startsWith('/')
  ) {
    throw new Error('Ruta de foto no válida en la copia');
  }
  return ruta;
}

/**
 * Comprobación ESTRUCTURAL de una copia (sin descifrar). Devuelve la lista de problemas; vacía si
 * la copia está completa: cada tabla con todas sus partes, cada foto esperada presente, ningún
 * archivo de más y la marca `completa`. Los resúmenes SHA-256 se comprueban aparte.
 */
export function validarCopia(m, archivos) {
  const problemas = [];
  if (m?.formato !== FORMATO) return [`formato desconocido: ${m?.formato}`];
  if (!CLAVE_ID.test(m.claveId ?? '')) problemas.push('identificador de clave no válido');
  const esperados = new Set();
  const tablas = Object.entries(m.tablas ?? {});
  for (const t of ['gsb.incidencias', 'gsb.fotos', 'gsb.auditoria'])
    if (!(t in (m.tablas ?? {}))) problemas.push(`falta la tabla ${t}`);
  for (const [tabla, { filas, partes }] of tablas) {
    if (!TABLA.test(tabla)) {
      problemas.push(`nombre de tabla no válido: ${tabla}`);
      continue;
    }
    if (!Number.isInteger(filas) || filas < 0) problemas.push(`filas no válidas en ${tabla}`);
    if (!Number.isInteger(partes) || partes < 1) problemas.push(`partes no válidas en ${tabla}`);
    for (let p = 0; p < partes; p++) esperados.add(nombreParte(tabla, p));
  }
  for (const bucket of BUCKETS) {
    const ids = m.fotos?.[bucket];
    if (!Array.isArray(ids)) {
      problemas.push(`falta la lista de fotos de ${bucket}`);
      continue;
    }
    for (const id of ids) {
      if (!ID_FOTO.test(id)) problemas.push(`huella de foto no válida en ${bucket}`);
      else esperados.add(nombreFoto(bucket, id));
    }
  }
  const hay = new Set(archivos);
  for (const f of esperados) if (!hay.has(f)) problemas.push(`falta ${f}`);
  for (const f of hay)
    if (f !== 'manifiesto.json' && !esperados.has(f)) problemas.push(`sobra ${f}`);
  if (m.completa !== true) problemas.push('la copia no está marcada como completa');
  return problemas;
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
 * Limpia un mensaje de error de PostgreSQL, gpg o de una petición antes de mostrarlo en el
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
