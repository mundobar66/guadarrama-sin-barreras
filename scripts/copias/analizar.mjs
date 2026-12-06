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

/** Tamaño de la clave RSA de VXG (docs/copias-de-seguridad.md). */
export const RSA_BITS = 4096;
/** Margen inferior del entero RSA cifrado: es aleatorio módulo n (probabilidad de quedar fuera ≈ 2^-64). */
const RSA_BITS_MIN = RSA_BITS - 63;
/** SEIPD v1 mínimo: versión + prefijo AES (16 + 2) + un paquete interior mínimo (2) + MDC (22). */
const SEIPD_MIN = 1 + 18 + 2 + 22;
/** Tramo de texto imprimible que delata contenido en claro (en datos aleatorios ≈ (95/256)^24). */
const TRAMO_EN_CLARO = 24;

/**
 * Lee un paquete OpenPGP completo (RFC 4880 §4.2), formatos antiguo y nuevo, incluidas las cadenas
 * de longitudes PARCIALES (que pgcrypto usa en los mensajes grandes). Devuelve la etiqueta, el
 * cuerpo (concatenado) y la posición siguiente. Rechaza longitudes indeterminadas, primeros tramos
 * parciales de menos de 512 bytes y cualquier truncamiento.
 */
function leerPaquete(b, i) {
  const ctb = b[i];
  if (ctb === undefined || (ctb & 0x80) === 0) throw new Error('no es un mensaje OpenPGP');
  const exigir = (n) => {
    if (n > b.length) throw new Error('mensaje OpenPGP truncado');
  };
  if ((ctb & 0x40) === 0) {
    const etiqueta = (ctb >> 2) & 0x0f;
    const tipo = ctb & 3;
    if (tipo === 3) throw new Error('longitud indeterminada no admitida');
    const tam = [1, 2, 4][tipo];
    exigir(i + 1 + tam);
    const largo = tam === 1 ? b[i + 1] : tam === 2 ? (b[i + 1] << 8) | b[i + 2] : u32(b, i + 1);
    const inicio = i + 1 + tam;
    exigir(inicio + largo);
    return { etiqueta, cuerpo: b.subarray(inicio, inicio + largo), fin: inicio + largo };
  }
  const etiqueta = ctb & 0x3f;
  const tramos = [];
  let pos = i + 1;
  let primero = true;
  for (;;) {
    exigir(pos + 1);
    const l1 = b[pos];
    let largo;
    let parcial = false;
    if (l1 < 192) {
      largo = l1;
      pos += 1;
    } else if (l1 < 224) {
      exigir(pos + 2);
      largo = ((l1 - 192) << 8) + b[pos + 1] + 192;
      pos += 2;
    } else if (l1 === 255) {
      exigir(pos + 5);
      largo = u32(b, pos + 1);
      pos += 5;
    } else {
      largo = 1 << (l1 & 0x1f);
      parcial = true;
      if (primero && largo < 512) throw new Error('primer tramo parcial de menos de 512 bytes');
      pos += 1;
    }
    exigir(pos + largo);
    tramos.push(b.subarray(pos, pos + largo));
    pos += largo;
    primero = false;
    if (!parcial) break;
  }
  const cuerpo = tramos.length === 1 ? tramos[0] : new Uint8Array(Buffer.concat(tramos));
  return { etiqueta, cuerpo, fin: pos };
}

/** Longitud del tramo más largo de bytes ASCII imprimibles. */
function tramoImprimible(b) {
  let max = 0;
  let actual = 0;
  for (const x of b) {
    actual = x >= 0x20 && x <= 0x7e ? actual + 1 : 0;
    if (actual > max) max = actual;
  }
  return max;
}

/**
 * Comprobación ESTRUCTURAL, sin la clave privada, de que un archivo tiene la FORMA de un mensaje
 * OpenPGP cifrado con la clave pública RSA de VXG y protegido contra manipulación:
 *   · exactamente dos paquetes: PKESK v3 (etiqueta 1) y SEIPD v1 (etiqueta 18), sin datos de más;
 *   · PKESK: algoritmo RSA (1 o 2) y un entero cifrado de RSA_BITS bits (−63), con su longitud
 *     exacta y sin ceros a la izquierda;
 *   · SEIPD: versión 1 y longitud mínima; longitudes parciales válidas;
 *   · el supuesto cifrado no contiene tramos largos de texto imprimible (contenido en claro).
 *
 * LÍMITE (GSB-148): NO es una validación criptográfica. Sin la clave privada nadie puede demostrar
 * que el contenido esté realmente cifrado para esa clave: un bloque fabricado con bytes aleatorios
 * y la forma correcta pasaría esta comprobación. La garantía criptográfica solo la da el
 * descifrado con integridad (GOODMDC) de `restaurar`, con la clave privada.
 */
export function inspeccionarPgp(datos) {
  const b = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  const p1 = leerPaquete(b, 0);
  if (p1.etiqueta !== 1) throw new Error('el mensaje no está cifrado con clave pública');
  const c = p1.cuerpo;
  if (c.length < 12 || c[0] !== 3) throw new Error('paquete de clave de sesión no admitido');
  const claveId = Buffer.from(c.subarray(1, 9)).toString('hex').toUpperCase();
  const algoritmo = c[9];
  if (algoritmo !== 1 && algoritmo !== 2) throw new Error('algoritmo de clave pública no RSA');
  const bits = (c[10] << 8) | c[11];
  const bytes = Math.ceil(bits / 8);
  if (bits < RSA_BITS_MIN || bits > RSA_BITS)
    throw new Error(`material RSA no válido (${bits} bits; se esperan ${RSA_BITS})`);
  if (c.length !== 12 + bytes) throw new Error('longitud del material RSA incoherente');
  const alto = c[12];
  if (alto === 0 || 32 - Math.clz32(alto) !== bits - (bytes - 1) * 8)
    throw new Error('material RSA con longitud en bits incoherente');

  const p2 = leerPaquete(b, p1.fin);
  if (p2.etiqueta !== 18) throw new Error('el mensaje no tiene protección de integridad (SEIPD)');
  if (p2.cuerpo[0] !== 1) throw new Error(`versión SEIPD no admitida (${p2.cuerpo[0]})`);
  if (p2.cuerpo.length < SEIPD_MIN) throw new Error('datos cifrados demasiado cortos');
  if (p2.fin !== b.length) throw new Error('mensaje OpenPGP con datos de más');
  if (tramoImprimible(p2.cuerpo.subarray(1)) >= TRAMO_EN_CLARO)
    throw new Error('el supuesto contenido cifrado contiene texto en claro');
  return { claveId, algoritmo, bitsRsa: bits };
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
