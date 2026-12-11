#!/usr/bin/env node
/**
 * Copias de seguridad CIFRADAS EN ORIGEN (GSB-139, propuesta D de GSB-132; P-41).
 * Ver docs/copias-de-seguridad.md.
 *
 * Los datos salen de Supabase ya cifrados con la clave PÚBLICA OpenPGP de VXG. La clave privada no
 * está en GitHub ni en Supabase: quien ejecuta `crear` y `verificar` NUNCA ve datos en claro.
 *
 *   crear <dir>       Secretos: GSB_COPIA_DB_URL (credencial gsb_copias, que solo puede ejecutar
 *                     las funciones de exportación) y GSB_COPIA_FOTOS_CLAVE (función exportar-fotos).
 *                     Variable: GSB_COPIA_CLAVE_ID (identificador de la subclave esperada).
 *     1. En UNA transacción de solo lectura (instantánea coherente): comprueba que la base de datos
 *        cifra con la clave esperada, recibe cada tabla de `gsb` cifrada por partes y la lista de
 *        fotografías esperadas (huellas opacas, sin rutas).
 *     2. Pide cada fotografía, ya cifrada, a la función `exportar-fotos` (sin claves S3).
 *     3. Comprueba que cada archivo es un mensaje OpenPGP para la clave esperada, con integridad.
 *     4. Si falta algo, RECHAZA la copia: no genera archivo y termina con 2.
 *     5. Manifiesto (recuentos, huellas y SHA-256 de cada archivo), `copia-gsb-<fecha>.tar` y su
 *        `.sha256`.
 *     Salida 0 = completa; 2 = incompleta (rechazada, sin archivo); 1 = error.
 *
 *   verificar <dir>   Sin secretos. Variable: GSB_COPIA_CLAVE_ID.
 *     SHA-256 del archivo, SHA-256 de cada archivo frente al manifiesto, estructura completa (todas
 *     las partes y fotos, nada de más) y cabecera OpenPGP de cada archivo (clave esperada, RSA e
 *     integridad SEIPD). Salida 0 = íntegra y completa; 1 = error.
 *
 *   restaurar <dir> <destino>   FUERA de GitHub, con la clave privada (GNUPGHOME) y un PostgreSQL
 *                     local (DATABASE_URL). Para la prueba trimestral y ante una pérdida real.
 *     Verifica, descifra exigiendo la integridad de GnuPG, restaura los datos en la base local
 *     `gsb_restauracion_copia` (con las migraciones del repositorio), compara las filas tabla a
 *     tabla y descifra las fotos en `<destino>/fotos/<bucket>/<ruta>`, comprobando que están todas.
 *     Exige DATABASE_URL explícita a loopback literal sin parámetros, base de restauración
 *     ausente, destino nuevo sin enlaces y las mismas migraciones que anota el manifiesto.
 *     Nunca elimina una base existente ni sobrescribe una carpeta de fotos.
 *     Salida 0 = recuperable y completa; 1 = error.
 *
 * Los registros solo muestran recuentos y mensajes de error LIMPIOS (sin filas, valores ni URL).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  validarConexionRestauracion,
  validarDestinoRestauracion,
  validarMigracionesRestauracion,
} from './restauracion-segura.mjs';
import {
  BUCKETS,
  FORMATO,
  RSA_BITS,
  comprobarManifiesto,
  diferencias,
  inspeccionarPgp,
  nombreFoto,
  nombreParte,
  rutaSegura,
  sanear,
  validarCopia,
} from './analizar.mjs';

const raiz = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const [orden, dirArg, destinoArg] = process.argv.slice(2);
const salida = resolve(dirArg ?? 'copia');
const CLAVE_ID = (process.env.GSB_COPIA_CLAVE_ID ?? '').trim().toUpperCase();
const BD_RESTAURACION = 'gsb_restauracion_copia';
const FILAS_POR_PARTE = Number(process.env.GSB_COPIA_FILAS_POR_PARTE ?? 2000);
const MAX_FOTO = 8 * 1024 * 1024; // una foto cifrada (las originales tienen 5 MiB como máximo)

class ErrorCopia extends Error {}
const fallar = (mensaje) => {
  throw new ErrorCopia(mensaje);
};
const sha256 = (datos) => createHash('sha256').update(datos).digest('hex');
const sha256Archivo = (archivo) => sha256(readFileSync(archivo));

/** Ejecuta un programa sin mostrar sus argumentos; si falla, solo un mensaje limpio. */
function ejecutar(cmd, args, { nombre = cmd, input, stdio } = {}) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    input,
    stdio,
    maxBuffer: 1024 * 1024 * 64,
  });
  if (r.status !== 0) {
    fallar(`${nombre} terminó con error: ${sanear(`${r.stderr ?? ''}${r.error?.message ?? ''}`)}`);
  }
  return r.stdout ?? '';
}

/** Lista de archivos (rutas relativas con «/») bajo un directorio. */
function archivosBajo(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) =>
      relative(dir, join(e.parentPath ?? e.path, e.name))
        .split('\\')
        .join('/'),
    )
    .sort();
}

function resumenes(dir) {
  const r = {};
  for (const f of archivosBajo(dir))
    if (f !== 'manifiesto.json') r[f] = sha256Archivo(join(dir, f));
  return r;
}

function exigirClaveId() {
  if (!/^[0-9A-F]{16}$/.test(CLAVE_ID))
    fallar(
      'falta GSB_COPIA_CLAVE_ID (identificador de 16 caracteres hexadecimales de la subclave)',
    );
}

/** Comprueba que un archivo cifrado va dirigido a la clave esperada (sin descifrarlo). */
function comprobarCifrado(datos, nombre) {
  let info;
  try {
    info = inspeccionarPgp(datos);
  } catch (e) {
    fallar(`${nombre}: ${e.message}`);
  }
  if (info.claveId !== CLAVE_ID) fallar(`${nombre}: cifrado para otra clave (${info.claveId})`);
}

// ---------------------------------------------------------------------------------------------
// crear
// ---------------------------------------------------------------------------------------------
async function pedirFoto(url, clave, id) {
  for (let intento = 1; intento <= 3; intento++) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-gsb-copia': clave },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    if (r?.ok) {
      const datos = new Uint8Array(await r.arrayBuffer());
      if (datos.length > 0 && datos.length <= MAX_FOTO) return datos;
    }
    if (r && (r.status === 401 || r.status === 404 || r.status === 503))
      return { estado: r.status };
    await new Promise((ok) => setTimeout(ok, 1000 * intento));
  }
  return { estado: 'sin respuesta' };
}

async function crear(trabajo) {
  const ORIGEN = process.env.GSB_COPIA_DB_URL ?? '';
  const SUPABASE = (process.env.GSB_SUPABASE_URL ?? '').replace(/\/$/, '');
  const URL_FOTOS =
    process.env.GSB_COPIA_FOTOS_URL ?? (SUPABASE && `${SUPABASE}/functions/v1/exportar-fotos`);
  const CLAVE_FOTOS = process.env.GSB_COPIA_FOTOS_CLAVE ?? '';
  if (!ORIGEN) fallar('falta GSB_COPIA_DB_URL');
  exigirClaveId();

  const fecha = new Date().toISOString().replace(/[:]/g, '').slice(0, 15) + 'Z';
  const paquete = join(trabajo, 'paquete');
  mkdirSync(join(paquete, 'datos'), { recursive: true });

  // 1. Datos cifrados, en una sola instantánea de solo lectura.
  console.log('1/4 Recibiendo las tablas de gsb, cifradas en origen…');
  const tablas = {};
  const fotos = Object.fromEntries(BUCKETS.map((b) => [b, []]));
  const cliente = new pg.Client({ connectionString: ORIGEN });
  await cliente.connect();
  try {
    await cliente.query('begin isolation level repeatable read read only');
    const { rows: u } = await cliente.query(
      'select current_user::text as u, gsb.copias_clave_id() as id',
    );
    // GSB-148: impide el sistema ANTERIOR (lectura directa de las tablas, datos en claro). La
    // credencial solo puede ejecutar la exportación cifrada: si puede leer algo de gsb o es
    // superusuaria, se aborta sin leer nada.
    const { rows: lectura } = await cliente.query(
      `select (select rolsuper from pg_roles where rolname = current_user) as superusuaria,
              (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname = 'gsb' and c.relkind in ('r', 'v', 'm', 'p')
                 and has_table_privilege(c.oid, 'SELECT')) as legibles`,
    );
    if (lectura[0].superusuaria || lectura[0].legibles > 0)
      fallar(
        `la credencial puede leer datos en claro (${lectura[0].legibles} tablas legibles): ` +
          'solo se admite una credencial sin lectura, como gsb_copias tras la migración 20261208100000',
      );
    console.log('  Credencial: sin lectura de tablas (solo exportación cifrada)');
    if (!u[0].id)
      fallar('la base de datos no tiene clave pública de copias (gsb.establecer_clave_copias)');
    if (u[0].id !== CLAVE_ID)
      fallar(`la base de datos cifra para la clave ${u[0].id}, no para la esperada ${CLAVE_ID}`);
    await cliente.query(
      'declare exportacion no scroll cursor for select * from gsb.exportar_copia_cifrada($1)',
      [FILAS_POR_PARTE],
    );
    for (;;) {
      const { rows } = await cliente.query('fetch 20 from exportacion');
      if (!rows.length) break;
      for (const r of rows) {
        const nombre = nombreParte(r.tabla, r.parte);
        comprobarCifrado(r.datos, nombre);
        writeFileSync(join(paquete, nombre), r.datos);
        const t = (tablas[r.tabla] ??= { filas: 0, partes: 0 });
        t.filas += r.filas;
        t.partes += 1;
      }
    }
    await cliente.query('close exportacion');
    const { rows: esperadas } = await cliente.query(
      'select bucket, id from gsb.exportar_copia_fotos_esperadas()',
    );
    for (const f of esperadas) {
      if (!BUCKETS.includes(f.bucket)) fallar(`bucket desconocido: ${f.bucket}`);
      fotos[f.bucket].push(f.id);
    }
    await cliente.query('commit');
  } finally {
    await cliente.end().catch(() => undefined);
  }

  // 2. Fotografías, cifradas dentro de Supabase.
  const total = BUCKETS.reduce((n, b) => n + fotos[b].length, 0);
  console.log(`2/4 Recibiendo ${total} fotografías, cifradas en origen…`);
  const faltan = Object.fromEntries(BUCKETS.map((b) => [b, 0]));
  const motivos = new Set();
  if (total && (!URL_FOTOS || CLAVE_FOTOS.length < 32)) {
    for (const b of BUCKETS) faltan[b] = fotos[b].length;
    motivos.add('falta GSB_COPIA_FOTOS_CLAVE');
  } else {
    for (const bucket of BUCKETS) {
      mkdirSync(join(paquete, 'fotos', bucket), { recursive: true });
      for (const id of fotos[bucket]) {
        const r = await pedirFoto(URL_FOTOS, CLAVE_FOTOS, id);
        if (!(r instanceof Uint8Array)) {
          faltan[bucket] += 1;
          motivos.add(`respuesta ${r.estado}`);
          continue;
        }
        const nombre = nombreFoto(bucket, id);
        comprobarCifrado(r, nombre);
        writeFileSync(join(paquete, nombre), r);
      }
    }
  }
  const completa = BUCKETS.every((b) => faltan[b] === 0);

  // 3. Manifiesto: recuentos, huellas opacas y SHA-256. Ningún dato personal.
  console.log('3/4 Comprobando la estructura y escribiendo el manifiesto…');
  const manifiesto = {
    formato: FORMATO,
    fecha,
    contenido:
      'Tablas del esquema gsb (JSON por filas) y fotografías de fotos-cuarentena y fotos-publicas, ' +
      'cifradas en origen con OpenPGP (AES-256 e integridad) para la clave indicada',
    claveId: CLAVE_ID,
    tablas,
    fotos,
    completa,
    archivos: resumenes(paquete),
    migracionesDelRepositorio: readdirSync(join(raiz, 'supabase', 'migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort(),
  };
  for (const [t, { filas, partes }] of Object.entries(tablas).sort())
    console.log(`  ${t}: ${filas} filas (${partes} ${partes === 1 ? 'parte' : 'partes'})`);
  for (const b of BUCKETS)
    console.log(`  Fotos ${b}: ${fotos[b].length - faltan[b]} de ${fotos[b].length}`);
  if (!completa) {
    console.log(
      `COPIA INCOMPLETA Y RECHAZADA (${[...motivos].join(', ')}): no se genera ningún archivo.`,
    );
    return 2;
  }
  const problemas = validarCopia(manifiesto, archivosBajo(paquete));
  if (problemas.length) fallar(`la copia no es coherente: ${problemas.slice(0, 5).join('; ')}`);
  writeFileSync(join(paquete, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2) + '\n');

  // 4. Archivo final (sin comprimir: el contenido cifrado no se comprime).
  console.log('4/4 Empaquetando…');
  mkdirSync(salida, { recursive: true });
  const archivo = join(salida, `copia-gsb-${fecha}.tar`);
  ejecutar('tar', ['-C', paquete, '-cf', archivo, '.']);
  const sha = sha256Archivo(archivo);
  writeFileSync(`${archivo}.sha256`, `${sha}  ${basename(archivo)}\n`);
  console.log(
    `  Archivo: ${basename(archivo)} (${(statSync(archivo).size / 1024).toFixed(1)} KiB)`,
  );
  console.log(`  SHA-256: ${sha}`);
  console.log(`  Cifrado para la clave ${CLAVE_ID}: GitHub no puede descifrarlo.`);
  return 0;
}

// ---------------------------------------------------------------------------------------------
// verificar (sin secretos)
// ---------------------------------------------------------------------------------------------
function abrir(trabajo) {
  const archivos = readdirSync(salida).filter((f) => f.endsWith('.tar'));
  if (archivos.length !== 1) fallar(`se esperaba un archivo .tar y hay ${archivos.length}`);
  const archivo = join(salida, archivos[0]);
  const anotado = existsSync(`${archivo}.sha256`)
    ? readFileSync(`${archivo}.sha256`, 'utf8').split(/\s+/)[0]
    : '';
  if (sha256Archivo(archivo) !== anotado)
    fallar('el SHA-256 del archivo no coincide con su .sha256');
  const dir = join(trabajo, 'paquete');
  mkdirSync(dir);
  ejecutar('tar', ['-C', dir, '-xf', archivo]);
  if (!existsSync(join(dir, 'manifiesto.json'))) fallar('el archivo no contiene manifiesto.json');
  const manifiesto = JSON.parse(readFileSync(join(dir, 'manifiesto.json'), 'utf8'));
  return { dir, manifiesto };
}

function verificarEn(trabajo) {
  exigirClaveId();
  console.log('1/3 Comprobando el SHA-256 del archivo…');
  const { dir, manifiesto } = abrir(trabajo);
  if (manifiesto.claveId !== CLAVE_ID)
    fallar(
      `la copia está cifrada para la clave ${manifiesto.claveId}, no para la esperada ${CLAVE_ID}`,
    );

  console.log('2/3 Comprobando el SHA-256 y la estructura de cada archivo…');
  const presentes = archivosBajo(dir);
  const p1 = comprobarManifiesto(manifiesto.archivos ?? {}, resumenes(dir));
  if (p1.length)
    fallar(
      `el paquete no coincide con su manifiesto (${p1.length} discrepancias): ${p1.slice(0, 3).join('; ')}`,
    );
  const p2 = validarCopia(manifiesto, presentes);
  if (p2.length)
    fallar(`copia incompleta o incoherente (${p2.length} problemas): ${p2.slice(0, 3).join('; ')}`);

  console.log(
    '3/3 Comprobación ESTRUCTURAL de cada archivo (forma OpenPGP para la clave esperada)…',
  );
  let n = 0;
  for (const f of presentes) {
    if (f === 'manifiesto.json') continue;
    comprobarCifrado(readFileSync(join(dir, f)), f);
    n += 1;
  }
  console.log(`Copia ÍNTEGRA Y COMPLETA: ${n} archivos.`);
  console.log('  · Resúmenes SHA-256 (archivo y cada parte): correctos.');
  console.log(
    `  · Comprobación estructural: forma OpenPGP (RSA ${RSA_BITS}, SEIPD v1) para ${CLAVE_ID}.`,
  );
  console.log(
    '  · Validación criptográfica y restauración: NO realizadas aquí (requieren la clave ' +
      'privada: orden «restaurar», fuera de GitHub).',
  );
  for (const [t, { filas }] of Object.entries(manifiesto.tablas).sort())
    console.log(`  ${t}: ${filas} filas`);
  for (const b of BUCKETS) console.log(`  Fotos ${b}: ${manifiesto.fotos[b].length}`);
  return { dir, manifiesto };
}

// ---------------------------------------------------------------------------------------------
// restaurar (fuera de GitHub, con la clave privada)
// ---------------------------------------------------------------------------------------------
/** Descifra con GnuPG exigiendo la clave esperada y la verificación de integridad. */
function descifrar(origen, destino) {
  const frase = process.env.GSB_COPIA_FRASE_CLAVE;
  const args = ['--batch', '--yes', '--status-fd', '1', '--output', destino];
  const opciones = frase
    ? { input: frase, stdio: ['pipe', 'pipe', 'pipe'] }
    : { stdio: ['inherit', 'pipe', 'pipe'] };
  if (frase) args.unshift('--pinentry-mode', 'loopback', '--passphrase-fd', '0');
  const estado = ejecutar('gpg', [...args, '--decrypt', origen], { nombre: 'gpg', ...opciones });
  if (
    !new RegExp(`\\bENC_TO ${CLAVE_ID}\\b`).test(estado) ||
    !/\bDECRYPTION_OKAY\b/.test(estado) ||
    !/\bGOODMDC\b/.test(estado) ||
    /\b(DECRYPTION_FAILED|BADMDC)\b/.test(estado)
  )
    fallar(`GnuPG no confirma la integridad de ${basename(origen)}`);
}

async function restaurar(trabajo) {
  if (!destinoArg) fallar('uso: copia-seguridad.mjs restaurar <dir> <destino>');
  validarConexionRestauracion(process.env.DATABASE_URL);
  const destinoFotos = validarDestinoRestauracion(destinoArg);
  const { comprobarBdNueva, prepararBd, urlParaBd, listarMigraciones } =
    await import('../db/preparar-bd.mjs');
  await comprobarBdNueva(BD_RESTAURACION);
  const { dir, manifiesto } = verificarEn(trabajo);
  validarMigracionesRestauracion(
    manifiesto.migracionesDelRepositorio,
    (await listarMigraciones()).map((f) => basename(f)),
  );

  console.log('Restauración 1/3 Descifrando los datos…');
  const claro = join(trabajo, 'claro');
  mkdirSync(claro);
  const filasPorTabla = {};
  for (const [tabla, { partes }] of Object.entries(manifiesto.tablas)) {
    filasPorTabla[tabla] = [];
    for (let p = 0; p < partes; p++) {
      const salidaClaro = join(claro, `${tabla}.${p}.jsonl`);
      descifrar(join(dir, nombreParte(tabla, p)), salidaClaro);
      // Cada línea es el JSON de una fila tal como lo escribió PostgreSQL. NO se interpreta en
      // JavaScript (perdería el formato de los números y la precisión de los enteros grandes).
      for (const linea of readFileSync(salidaClaro, 'utf8').split('\n'))
        if (linea) filasPorTabla[tabla].push(linea);
      rmSync(salidaClaro);
    }
  }

  console.log(`Restauración 2/3 Cargando los datos en la base local ${BD_RESTAURACION}…`);
  // Reserva exclusiva: no sigue enlaces ni acepta una carpeta que haya aparecido desde el chequeo.
  mkdirSync(destinoFotos, { mode: 0o700 });
  await prepararBd(BD_RESTAURACION, { recrear: false });
  const c = new pg.Client({ connectionString: urlParaBd(BD_RESTAURACION) });
  await c.connect();
  const restaurado = {};
  let esperadas;
  try {
    await c.query('begin');
    // Réplica: sin disparadores ni claves ajenas (la copia ya es coherente; auth.users no se copia).
    await c.query('set local session_replication_role = replica');
    const { rows: existentes } = await c.query(
      "select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname = 'gsb'",
    );
    await c.query(`truncate ${existentes.map((r) => r.t).join(', ')}`);
    for (const [tabla, filas] of Object.entries(filasPorTabla)) {
      const [esquema, nombre] = tabla.split('.');
      const id = `${pg.escapeIdentifier(esquema)}.${pg.escapeIdentifier(nombre)}`;
      for (let i = 0; i < filas.length; i += 500)
        await c.query(
          `insert into ${id} overriding system value
           select * from jsonb_populate_recordset(null::${id}, $1::jsonb)`,
          [`[${filas.slice(i, i + 500).join(',')}]`],
        );
      // Las columnas de identidad continúan después del último valor restaurado.
      const { rows: ident } = await c.query(
        `select a.attname from pg_attribute a
         where a.attrelid = $1::regclass and a.attidentity <> '' and not a.attisdropped`,
        [id],
      );
      for (const { attname } of ident)
        await c.query(
          `select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${pg.escapeIdentifier(attname)}) from ${id}), 0) + 1, false)`,
          [id, attname],
        );
      restaurado[tabla] = (await c.query(`select count(*)::int as n from ${id}`)).rows[0].n;
    }
    await c.query('commit');
    esperadas = (await c.query('select bucket, ruta, id from gsb.copias_fotos_esperadas')).rows;
  } finally {
    await c.end().catch(() => undefined);
  }
  const esperado = Object.fromEntries(
    Object.entries(manifiesto.tablas).map(([t, v]) => [t, v.filas]),
  );
  const difs = diferencias(esperado, restaurado);
  if (difs.length) fallar(`la restauración no coincide:\n  ${difs.join('\n  ')}`);

  console.log(`Restauración 3/3 Descifrando las fotografías en ${destinoFotos}…`);
  const porId = new Map(esperadas.map((f) => [`${f.bucket}/${f.id}`, f]));
  for (const bucket of BUCKETS) {
    const enCopia = new Set(manifiesto.fotos[bucket]);
    const enDatos = esperadas.filter((f) => f.bucket === bucket);
    if (enDatos.length !== enCopia.size || enDatos.some((f) => !enCopia.has(f.id)))
      fallar(`las fotos de ${bucket} no coinciden con los datos restaurados`);
    for (const id of enCopia) {
      const f = porId.get(`${bucket}/${id}`);
      const ruta = join(destinoFotos, 'fotos', bucket, rutaSegura(f.ruta));
      mkdirSync(dirname(ruta), { recursive: true });
      descifrar(join(dir, nombreFoto(bucket, id)), ruta);
    }
  }

  console.log('Copia RECUPERABLE:');
  console.log(
    '  · Validación criptográfica: cada archivo descifrado con la clave privada y GOODMDC.',
  );
  console.log(
    '  · Restauración efectiva: filas restauradas iguales a las de la copia en cada tabla.',
  );
  for (const [t, n] of Object.entries(esperado).sort())
    console.log(`  ${t}: ${n} filas (restauradas: ${restaurado[t]})`);
  for (const b of BUCKETS) console.log(`  Fotos ${b}: ${manifiesto.fotos[b].length} descifradas`);
  console.log(`Datos en la base local «${BD_RESTAURACION}»; fotos en ${destinoFotos}/fotos/.`);
  return 0;
}

// ---------------------------------------------------------------------------------------------
// GnuPG necesita una ruta corta para su «socket»: el directorio de trabajo va en el temporal.
const trabajo = mkdtempSync(join(tmpdir(), 'gsb-copia-'));
try {
  if (orden === 'crear') process.exitCode = await crear(trabajo);
  else if (orden === 'verificar') {
    verificarEn(trabajo);
    process.exitCode = 0;
  } else if (orden === 'restaurar') process.exitCode = await restaurar(trabajo);
  else fallar('uso: copia-seguridad.mjs crear|verificar|restaurar <directorio> [destino]');
} catch (e) {
  console.error(
    `ERROR: ${e instanceof ErrorCopia ? e.message : `fallo inesperado: ${sanear(e?.message)}`}`,
  );
  process.exitCode = 1;
} finally {
  // Siempre se borra el directorio de trabajo (en `restaurar` contiene datos descifrados).
  rmSync(trabajo, { recursive: true, force: true });
}
