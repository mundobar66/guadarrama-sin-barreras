#!/usr/bin/env node
/**
 * Copia de seguridad cifrada y verificada de la plataforma (GSB-106, revisada en GSB-124).
 * Ver docs/copias-de-seguridad.md.
 *
 * Dos órdenes, para que cada paso del flujo reciba SOLO los secretos que necesita:
 *
 *   crear <dir>       (secretos: GSB_COPIA_DB_URL, GSB_COPIA_FRASE y, opcionales,
 *                      GSB_COPIA_S3_ID y GSB_COPIA_S3_CLAVE)
 *     1. Vuelca los DATOS del esquema `gsb` (pg_dump, solo datos, con RLS activa: funciona con la
 *        credencial de solo lectura `gsb_copias`).
 *     2. Copia las fotografías: con las claves S3 de Storage, los DOS buckets (cuarentena privada y
 *        públicas); sin ellas, solo las públicas por su URL. Comprueba que están TODAS las que
 *        `gsb.fotos` espera.
 *     3. Manifiesto con el SHA-256 de cada archivo, empaquetado y cifrado AES-256 (GnuPG). Escribe
 *        `<copia>.tar.gpg` y `<copia>.tar.gpg.sha256`. Borra todo lo que no está cifrado.
 *     Salida 0 = completa; 2 = cifrada pero INCOMPLETA (faltan fotos); 1 = error.
 *
 *   verificar <dir>   (secreto: GSB_COPIA_FRASE; DATABASE_URL local o de CI)
 *     Comprueba el SHA-256 del archivo cifrado, lo descifra exigiendo la verificación de
 *     integridad de GnuPG, comprueba el SHA-256 de cada archivo con el manifiesto, restaura los
 *     datos en un PostgreSQL EFÍMERO con las migraciones y compara las filas tabla a tabla.
 *     Salida 0 = recuperable y completa; 2 = recuperable pero incompleta; 1 = error.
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
  comprobarManifiesto,
  contarFilas,
  diferencias,
  fotosEsperadas,
  fotosQueFaltan,
  sanear,
} from './analizar.mjs';

const raiz = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const [orden, dirArg] = process.argv.slice(2);
const salida = resolve(dirArg ?? 'copia');
const FRASE = process.env.GSB_COPIA_FRASE ?? '';
const IMAGEN = process.env.GSB_PG_DOCKER ?? '';
const BD_PRUEBA = 'gsb_restauracion_copia';
const BUCKETS = { cuarentena: 'fotos-cuarentena', publicas: 'fotos-publicas' };

class ErrorCopia extends Error {}
const fallar = (mensaje) => {
  throw new ErrorCopia(mensaje);
};
const sha256 = (archivo) => createHash('sha256').update(readFileSync(archivo)).digest('hex');

/** Ejecuta un programa sin mostrar sus argumentos; si falla, solo un mensaje limpio. */
function ejecutar(cmd, args, { env = {}, input, nombre = cmd } = {}) {
  const r = spawnSync(cmd, args, {
    env: { ...process.env, ...env },
    encoding: 'utf8',
    input,
    maxBuffer: 1024 * 1024 * 64,
  });
  if (r.status !== 0) {
    fallar(`${nombre} terminó con error: ${sanear(`${r.stderr ?? ''}${r.error?.message ?? ''}`)}`);
  }
  return r.stdout;
}

/** Herramienta de PostgreSQL, local o en Docker (misma versión que el servidor). */
function pgTool(herramienta, args, { dirs = [], env = {} } = {}) {
  if (!IMAGEN) return ejecutar(herramienta, args, { env });
  const montajes = dirs.flatMap((d) => ['-v', `${d}:${d}`]);
  const variables = Object.keys(env).flatMap((k) => ['-e', k]);
  return ejecutar(
    'docker',
    ['run', '--rm', '--network', 'host', ...montajes, ...variables, IMAGEN, herramienta, ...args],
    { env, nombre: herramienta },
  );
}

function gpg(args, { estado = false } = {}) {
  return ejecutar(
    'gpg',
    [
      '--batch',
      '--yes',
      '--pinentry-mode',
      'loopback',
      '--passphrase-fd',
      '0',
      ...(estado ? ['--status-fd', '1'] : []),
      ...args,
    ],
    { input: FRASE },
  );
}

/** Lista de archivos (rutas relativas) bajo un directorio. */
function archivosBajo(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) =>
      relative(dir, join(e.parentPath ?? e.path, e.name))
        .split('\\')
        .join('/'),
    );
}

function resumenes(dir) {
  const r = {};
  for (const f of archivosBajo(dir).sort())
    if (f !== 'manifiesto.json') r[f] = sha256(join(dir, f));
  return r;
}

// ---------------------------------------------------------------------------------------------
// crear
// ---------------------------------------------------------------------------------------------
async function crear(trabajo) {
  const ORIGEN = process.env.GSB_COPIA_DB_URL ?? '';
  const SUPABASE = (process.env.GSB_SUPABASE_URL ?? '').replace(/\/$/, '');
  const S3_ID = process.env.GSB_COPIA_S3_ID ?? '';
  const S3_CLAVE = process.env.GSB_COPIA_S3_CLAVE ?? '';
  if (!ORIGEN || FRASE.length < 32)
    fallar('faltan GSB_COPIA_DB_URL o GSB_COPIA_FRASE (32 caracteres como mínimo)');

  const fecha = new Date().toISOString().replace(/[:]/g, '').slice(0, 15) + 'Z';
  const paquete = join(trabajo, 'paquete');
  mkdirSync(paquete);

  // 0. Con la credencial de solo lectura, toda tabla necesita su política de lectura: sin ella,
  //    pg_dump con RLS devolvería CERO filas sin avisar.
  const cliente = new pg.Client({ connectionString: ORIGEN });
  await cliente.connect();
  try {
    const { rows } = await cliente.query('select current_user::text as u');
    if (rows[0].u === 'gsb_copias') {
      const sin = await cliente.query('select * from gsb.copias_tablas_sin_politica() t');
      if (sin.rows.length)
        fallar(`tablas sin política de copia: ${sin.rows.map((r) => r.t).join(', ')}`);
    }
    console.log(
      `Credencial: ${rows[0].u === 'gsb_copias' ? 'gsb_copias (solo lectura)' : 'propietaria'}`,
    );
  } finally {
    await cliente.end();
  }

  // 1. Volcado de datos del esquema gsb.
  console.log('1/3 Volcando los datos del esquema gsb…');
  pgTool(
    'pg_dump',
    [
      '--data-only',
      '--schema=gsb',
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '--enable-row-security',
      '--file',
      join(paquete, 'gsb.dump'),
      '--dbname',
      ORIGEN,
    ],
    { dirs: [paquete] },
  );
  const sqlDatos = join(trabajo, 'datos.sql');
  pgTool('pg_restore', ['--data-only', '--file', sqlDatos, join(paquete, 'gsb.dump')], {
    dirs: [trabajo],
  });
  const textoDatos = readFileSync(sqlDatos, 'utf8');
  const filas = contarFilas(textoDatos);
  if (!('gsb.incidencias' in filas)) fallar('el volcado no contiene gsb.incidencias');
  const esperadas = fotosEsperadas(textoDatos);
  rmSync(sqlDatos);

  // 2. Fotografías.
  const fotos = {};
  if (S3_ID && S3_CLAVE) {
    console.log('2/3 Copiando las fotografías de los dos buckets (S3 de Storage)…');
    const ref = new URL(SUPABASE).hostname.split('.')[0];
    const endpoint =
      process.env.GSB_COPIA_S3_URL ?? `https://${ref}.storage.supabase.co/storage/v1/s3`;
    for (const [tipo, bucket] of Object.entries(BUCKETS)) {
      const destino = join(paquete, 'fotos', bucket);
      mkdirSync(destino, { recursive: true });
      ejecutar(
        'aws',
        ['s3', 'sync', `s3://${bucket}`, destino, '--endpoint-url', endpoint, '--only-show-errors'],
        {
          env: {
            AWS_ACCESS_KEY_ID: S3_ID,
            AWS_SECRET_ACCESS_KEY: S3_CLAVE,
            AWS_DEFAULT_REGION: process.env.GSB_COPIA_S3_REGION ?? 'eu-central-1',
          },
          nombre: `copia del bucket ${bucket}`,
        },
      );
      fotos[tipo] = { esperadas: esperadas[tipo].length, presentes: archivosBajo(destino) };
    }
  } else {
    console.log('2/3 Sin claves S3: solo se copian las fotografías PÚBLICAS, por su URL…');
    const destino = join(paquete, 'fotos', BUCKETS.publicas);
    for (const ruta of esperadas.publicas) {
      const r = await fetch(
        `${SUPABASE}/storage/v1/object/public/${BUCKETS.publicas}/${ruta}`,
      ).catch(() => null);
      if (!r?.ok) continue;
      mkdirSync(dirname(join(destino, ruta)), { recursive: true });
      writeFileSync(join(destino, ruta), Buffer.from(await r.arrayBuffer()));
    }
    fotos.publicas = { esperadas: esperadas.publicas.length, presentes: archivosBajo(destino) };
    fotos.cuarentena = { esperadas: esperadas.cuarentena.length, presentes: [] };
  }
  const faltan = {
    cuarentena: fotosQueFaltan(esperadas.cuarentena, fotos.cuarentena.presentes).length,
    publicas: fotosQueFaltan(esperadas.publicas, fotos.publicas.presentes).length,
  };
  const completa = faltan.cuarentena === 0 && faltan.publicas === 0;

  // 3. Manifiesto (con el SHA-256 de cada archivo), empaquetado y cifrado.
  console.log('3/3 Empaquetando y cifrando (AES-256)…');
  const manifiesto = {
    formato: 'gsb-copia-2',
    fecha,
    contenido:
      'Datos del esquema gsb (pg_dump --data-only) y fotografías (fotos-cuarentena y fotos-publicas)',
    filas,
    fotos: {
      cuarentena: { esperadas: esperadas.cuarentena.length, faltan: faltan.cuarentena },
      publicas: { esperadas: esperadas.publicas.length, faltan: faltan.publicas },
      completa,
    },
    archivos: resumenes(paquete),
    migracionesDelRepositorio: readdirSync(join(raiz, 'supabase', 'migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort(),
  };
  writeFileSync(join(paquete, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2) + '\n');
  const tar = join(trabajo, 'copia.tar');
  ejecutar('tar', ['-C', paquete, '-cf', tar, '.']);
  rmSync(paquete, { recursive: true });
  mkdirSync(salida, { recursive: true });
  const cifrado = join(salida, `copia-gsb-${fecha}.tar.gpg`);
  gpg([
    '--symmetric',
    '--cipher-algo',
    'AES256',
    '--s2k-digest-algo',
    'SHA512',
    '--s2k-count',
    '65011712',
    '--output',
    cifrado,
    tar,
  ]);
  rmSync(tar);
  const shaCifrado = sha256(cifrado);
  writeFileSync(`${cifrado}.sha256`, `${shaCifrado}  ${basename(cifrado)}\n`);

  console.log(
    `  Archivo: ${basename(cifrado)} (${(statSync(cifrado).size / 1024).toFixed(1)} KiB)`,
  );
  console.log(`  SHA-256 del archivo cifrado: ${shaCifrado}`);
  for (const [t, n] of Object.entries(filas).sort()) console.log(`  ${t}: ${n} filas`);
  for (const tipo of ['cuarentena', 'publicas'])
    console.log(
      `  Fotos ${tipo}: ${esperadas[tipo].length - faltan[tipo]} de ${esperadas[tipo].length}`,
    );
  if (!completa) {
    console.log('COPIA INCOMPLETA: faltan fotografías (la copia cifrada se conserva igualmente).');
    return 2;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// verificar
// ---------------------------------------------------------------------------------------------
async function verificar(trabajo) {
  if (FRASE.length < 32) fallar('falta GSB_COPIA_FRASE (32 caracteres como mínimo)');
  const { prepararBd, urlParaBd } = await import('../db/preparar-bd.mjs');
  const cifrados = readdirSync(salida).filter((f) => f.endsWith('.tar.gpg'));
  if (cifrados.length !== 1) fallar(`se esperaba un archivo cifrado y hay ${cifrados.length}`);
  const cifrado = join(salida, cifrados[0]);

  // 1. Integridad del archivo cifrado.
  console.log('1/4 Comprobando el SHA-256 del archivo cifrado…');
  const anotado = readFileSync(`${cifrado}.sha256`, 'utf8').split(/\s+/)[0];
  if (sha256(cifrado) !== anotado) fallar('el SHA-256 del archivo cifrado no coincide');

  // 2. Descifrado con verificación de integridad (MDC/AEAD) de GnuPG.
  console.log('2/4 Descifrando con verificación de integridad…');
  const tar = join(trabajo, 'descifrado.tar');
  const estado = gpg(['--decrypt', '--output', tar, cifrado], { estado: true });
  if (!/\bDECRYPTION_OKAY\b/.test(estado) || /\b(DECRYPTION_FAILED|BADMDC)\b/.test(estado))
    fallar('GnuPG no confirma la integridad del contenido descifrado');
  const prueba = join(trabajo, 'prueba');
  mkdirSync(prueba);
  ejecutar('tar', ['-C', prueba, '-xf', tar]);
  rmSync(tar);

  // 3. Cada archivo frente a su SHA-256 del manifiesto (ni falta ni sobra ninguno).
  console.log('3/4 Comprobando el SHA-256 de cada archivo del paquete…');
  const leido = JSON.parse(readFileSync(join(prueba, 'manifiesto.json'), 'utf8'));
  const problemas = comprobarManifiesto(leido.archivos ?? {}, resumenes(prueba));
  if (problemas.length)
    fallar(`el paquete no coincide con su manifiesto (${problemas.length} discrepancias)`);

  // 4. Restauración en una base de datos efímera.
  console.log('4/4 Restaurando en una base de datos efímera…');
  const sqlPrueba = join(trabajo, 'restaurar.sql');
  pgTool('pg_restore', ['--data-only', '--file', sqlPrueba, join(prueba, 'gsb.dump')], {
    dirs: [trabajo],
  });
  await prepararBd(BD_PRUEBA); // migraciones del repositorio (solo admite hosts locales o de CI)
  const destino = urlParaBd(BD_PRUEBA);
  const cliente = new pg.Client({ connectionString: destino });
  await cliente.connect();
  const { rows } = await cliente.query(
    "select string_agg(format('%I.%I', schemaname, tablename), ', ') as t from pg_tables where schemaname = 'gsb'",
  );
  await cliente.end();
  // Réplica: sin disparadores ni claves ajenas (la copia ya es coherente; auth.users no se copia).
  // pg_restore 17 emite `SET transaction_timeout`, que PostgreSQL 15 y 16 no conocen.
  writeFileSync(
    sqlPrueba,
    readFileSync(sqlPrueba, 'utf8').replace(/^SET transaction_timeout = .*;$/m, ''),
  );
  const guion = join(trabajo, 'cargar.sql');
  writeFileSync(
    guion,
    `set session_replication_role = replica;\ntruncate ${rows[0].t};\n\\i ${sqlPrueba}\n`,
  );
  pgTool('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-1', '-f', guion, '-d', destino], {
    dirs: [trabajo],
  });
  const restaurado = {};
  const c2 = new pg.Client({ connectionString: destino });
  await c2.connect();
  for (const t of Object.keys(leido.filas)) {
    const [esquema, tabla] = t.split('.');
    const r = await c2.query(
      `select count(*)::int as n from ${pg.escapeIdentifier(esquema)}.${pg.escapeIdentifier(tabla)}`,
    );
    restaurado[t] = r.rows[0].n;
  }
  await c2.end();
  const difs = diferencias(leido.filas, restaurado);
  if (difs.length) fallar(`la restauración no coincide:\n  ${difs.join('\n  ')}`);

  console.log('Copia RECUPERABLE (descifrada, íntegra y restaurada):');
  for (const [t, n] of Object.entries(leido.filas).sort())
    console.log(`  ${t}: ${n} filas (restauradas: ${restaurado[t]})`);
  const f = leido.fotos ?? {};
  for (const tipo of ['cuarentena', 'publicas'])
    if (f[tipo])
      console.log(`  Fotos ${tipo}: ${f[tipo].esperadas - f[tipo].faltan} de ${f[tipo].esperadas}`);
  if (!f.completa) {
    console.log('COPIA INCOMPLETA: faltan fotografías.');
    return 2;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
const trabajo = mkdtempSync(join(tmpdir(), 'gsb-copia-'));
try {
  if (orden === 'crear') process.exitCode = await crear(trabajo);
  else if (orden === 'verificar') process.exitCode = await verificar(trabajo);
  else fallar('uso: copia-seguridad.mjs crear|verificar <directorio>');
} catch (e) {
  console.error(
    `ERROR: ${e instanceof ErrorCopia ? e.message : `fallo inesperado: ${sanear(e?.message)}`}`,
  );
  process.exitCode = 1;
} finally {
  // Siempre se borra todo lo que no está cifrado, también si algo ha fallado.
  rmSync(trabajo, { recursive: true, force: true });
}
