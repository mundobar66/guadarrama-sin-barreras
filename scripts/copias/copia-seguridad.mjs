#!/usr/bin/env node
/**
 * Copia de seguridad cifrada y verificada de la plataforma (GSB-106). Ver docs/copias-de-seguridad.md.
 *
 *  1. Vuelca los DATOS del esquema `gsb` (pg_dump, solo datos; la estructura está en
 *     supabase/migrations) y descarga las fotos publicadas por su URL pública.
 *  2. Empaqueta todo con un manifiesto (recuentos y SHA-256) y lo cifra con AES-256 (GnuPG,
 *     cifrado simétrico con la frase de paso que custodia VXG).
 *  3. Comprueba que se puede RECUPERAR: descifra el archivo cifrado, lo restaura en un
 *     PostgreSQL efímero con las migraciones del repositorio y compara las filas tabla a tabla.
 *  4. Borra todo lo que no está cifrado. Solo queda `<salida>/copia-gsb-<fecha>.tar.gpg`.
 *
 * Variables de entorno:
 *   GSB_COPIA_DB_URL   conexión a la base de datos de origen (secreto; nunca se imprime)
 *   GSB_COPIA_FRASE    frase de paso de cifrado (secreto; 32 caracteres como mínimo)
 *   GSB_SUPABASE_URL   URL del proyecto, para descargar las fotos públicas (vacía = sin fotos)
 *   DATABASE_URL       PostgreSQL LOCAL o de CI para la restauración de prueba
 *   GSB_PG_DOCKER      imagen de Docker con pg_dump/pg_restore/psql (p. ej. postgres:17)
 *
 * Uso: node scripts/copias/copia-seguridad.mjs [directorio_salida]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { prepararBd, urlParaBd } from '../db/preparar-bd.mjs';
import { contarFilas, diferencias, rutasFotosPublicas } from './analizar.mjs';

const raiz = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const salida = resolve(process.argv[2] ?? 'copia');
const ORIGEN = process.env.GSB_COPIA_DB_URL ?? '';
const FRASE = process.env.GSB_COPIA_FRASE ?? '';
const SUPABASE = (process.env.GSB_SUPABASE_URL ?? '').replace(/\/$/, '');
const IMAGEN = process.env.GSB_PG_DOCKER ?? '';
const BD_PRUEBA = 'gsb_restauracion_copia';

class ErrorCopia extends Error {}
function fallar(mensaje) {
  throw new ErrorCopia(mensaje);
}
if (!ORIGEN || FRASE.length < 32) {
  console.error('ERROR: faltan GSB_COPIA_DB_URL o GSB_COPIA_FRASE (32 caracteres como mínimo)');
  process.exit(1);
}

/** Ejecuta una herramienta de PostgreSQL (local o en Docker) sin mostrar sus argumentos. */
function pgTool(herramienta, args, { dirs = [], env = {} } = {}) {
  let r;
  if (IMAGEN) {
    const montajes = dirs.flatMap((d) => ['-v', `${d}:${d}`]);
    const variables = Object.keys(env).flatMap((k) => ['-e', k]);
    r = spawnSync(
      'docker',
      ['run', '--rm', '--network', 'host', ...montajes, ...variables, IMAGEN, herramienta, ...args],
      { env: { ...process.env, ...env }, encoding: 'utf8' },
    );
  } else {
    r = spawnSync(herramienta, args, { env: { ...process.env, ...env }, encoding: 'utf8' });
  }
  if (r.status !== 0) {
    // El mensaje de PostgreSQL no contiene la contraseña; aun así se ocultan las URL.
    const msg = `${r.stderr ?? ''}${r.error?.message ?? ''}`.replace(
      /postgres(ql)?:\/\/\S+/g,
      '<url>',
    );
    fallar(`${herramienta} terminó con error: ${msg.trim().slice(0, 500)}`);
  }
  return r.stdout;
}

function gpg(args, entrada) {
  const r = spawnSync(
    'gpg',
    ['--batch', '--yes', '--pinentry-mode', 'loopback', '--passphrase-fd', '0', ...args],
    {
      input: entrada,
      encoding: 'utf8',
    },
  );
  if (r.status !== 0) fallar(`gpg terminó con error: ${r.stderr.trim().slice(0, 300)}`);
}

const sha256 = (archivo) => createHash('sha256').update(readFileSync(archivo)).digest('hex');

function ejecutar(cmd, args, opciones = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opciones });
  if (r.status !== 0) fallar(`${cmd} terminó con error: ${(r.stderr ?? '').trim().slice(0, 300)}`);
}

const trabajo = mkdtempSync(join(tmpdir(), 'gsb-copia-'));
try {
  const fecha = new Date().toISOString().replace(/[:]/g, '').slice(0, 15) + 'Z';
  const paquete = join(trabajo, 'paquete');
  mkdirSync(paquete);

  // 1. Volcado de datos del esquema gsb (formato personalizado de pg_dump, comprimido).
  console.log('1/5 Volcando los datos del esquema gsb…');
  pgDump(paquete);
  const sqlDatos = join(trabajo, 'datos.sql');
  pgTool('pg_restore', ['--data-only', '--file', sqlDatos, join(paquete, 'gsb.dump')], {
    dirs: [trabajo],
  });
  const textoDatos = readFileSync(sqlDatos, 'utf8');
  const filas = contarFilas(textoDatos);
  if (!('gsb.incidencias' in filas)) fallar('el volcado no contiene gsb.incidencias');

  // 2. Fotos publicadas (solo las aprobadas; se descargan por su URL pública, sin claves).
  const rutas = SUPABASE ? rutasFotosPublicas(textoDatos) : [];
  console.log(`2/5 Descargando ${rutas.length} fotos publicadas…`);
  const fallidas = [];
  for (const ruta of rutas) {
    const r = await fetch(`${SUPABASE}/storage/v1/object/public/fotos-publicas/${ruta}`);
    if (!r.ok) {
      fallidas.push(ruta);
      continue;
    }
    const destino = join(paquete, 'fotos', ruta);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
  }
  rmSync(sqlDatos);

  // 3. Manifiesto, empaquetado y cifrado.
  console.log('3/5 Empaquetando y cifrando (AES-256)…');
  const migraciones = readdirSync(join(raiz, 'supabase', 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const manifiesto = {
    formato: 'gsb-copia-1',
    fecha,
    contenido: 'Datos del esquema gsb (pg_dump --data-only) y fotos publicadas',
    filas,
    fotos: { esperadas: rutas.length, descargadas: rutas.length - fallidas.length, fallidas },
    sha256Volcado: sha256(join(paquete, 'gsb.dump')),
    migracionesDelRepositorio: migraciones,
  };
  writeFileSync(join(paquete, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2) + '\n');
  const tar = join(trabajo, 'copia.tar');
  ejecutar('tar', ['-C', paquete, '-cf', tar, '.']);
  const shaTar = sha256(tar);
  mkdirSync(salida, { recursive: true });
  const cifrado = join(salida, `copia-gsb-${fecha}.tar.gpg`);
  gpg(
    [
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
    ],
    FRASE,
  );
  rmSync(paquete, { recursive: true });
  rmSync(tar);

  // 4. Recuperación de prueba a partir del archivo CIFRADO.
  console.log('4/5 Descifrando y restaurando en una base de datos efímera…');
  const prueba = join(trabajo, 'prueba');
  mkdirSync(prueba);
  const tarDescifrado = join(trabajo, 'descifrado.tar');
  gpg(['--decrypt', '--output', tarDescifrado, cifrado], FRASE);
  if (sha256(tarDescifrado) !== shaTar) fallar('el archivo descifrado no coincide con el original');
  ejecutar('tar', ['-C', prueba, '-xf', tarDescifrado]);
  const leido = JSON.parse(readFileSync(join(prueba, 'manifiesto.json'), 'utf8'));
  if (sha256(join(prueba, 'gsb.dump')) !== leido.sha256Volcado)
    fallar('SHA-256 del volcado incorrecto');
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
  const guion = join(trabajo, 'cargar.sql');
  // Réplica: sin disparadores ni claves ajenas (la copia ya es coherente; auth.users no se copia).
  // pg_restore 17 emite `SET transaction_timeout`, que PostgreSQL 15 y 16 no conocen.
  writeFileSync(
    sqlPrueba,
    readFileSync(sqlPrueba, 'utf8').replace(/^SET transaction_timeout = .*;$/m, ''),
  );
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

  // 5. Resumen (solo recuentos: sin datos personales).
  console.log('5/5 Copia verificada.');
  console.log(
    `  Archivo: ${cifrado.replace(raiz + '/', '')} (${(statSync(cifrado).size / 1024).toFixed(1)} KiB)`,
  );
  console.log(`  SHA-256 del archivo cifrado: ${sha256(cifrado)}`);
  for (const [t, n] of Object.entries(leido.filas).sort())
    console.log(`  ${t}: ${n} filas (restauradas: ${restaurado[t]})`);
  console.log(`  Fotos publicadas: ${leido.fotos.descargadas} de ${leido.fotos.esperadas}`);
  if (leido.fotos.fallidas.length)
    console.log(`  AVISO: ${leido.fotos.fallidas.length} fotos aprobadas no se pudieron descargar`);
} catch (e) {
  console.error(`ERROR: ${e instanceof ErrorCopia ? e.message : 'fallo inesperado'}`);
  if (!(e instanceof ErrorCopia))
    console.error(String(e?.stack ?? e).replace(/postgres(ql)?:\/\/\S+/g, '<url>'));
  process.exitCode = 1;
} finally {
  // Siempre se borra todo lo que no está cifrado, también si algo ha fallado.
  rmSync(trabajo, { recursive: true, force: true });
}

function pgDump(destinoDir) {
  pgTool(
    'pg_dump',
    [
      '--data-only',
      '--schema=gsb',
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '--file',
      join(destinoDir, 'gsb.dump'),
      '--dbname',
      ORIGEN,
    ],
    { dirs: [destinoDir] },
  );
}
