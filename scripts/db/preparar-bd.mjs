#!/usr/bin/env node
/**
 * Crea desde cero una base de datos PostgreSQL de PRUEBAS y aplica:
 *   1. supabase/pruebas/entorno-supabase.sql (emulación mínima de Supabase)
 *   2. supabase/migrations/*.sql en orden, cada una en su propia transacción
 *
 * Uso: node scripts/db/preparar-bd.mjs [nombre_bd]
 * Conexión de administración: DATABASE_URL (por defecto postgres://postgres:postgres@127.0.0.1:5432/postgres)
 *
 * Nunca debe apuntar a un proyecto real de Supabase: se niega si el host no es local.
 */
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const raiz = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const URL_ADMIN =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres';

export function urlParaBd(nombre) {
  const url = new URL(URL_ADMIN);
  url.pathname = `/${nombre}`;
  return url.toString();
}

function comprobarHostLocal() {
  const host = new URL(URL_ADMIN).hostname;
  if (!['127.0.0.1', 'localhost', 'postgres', '::1', '[::1]'].includes(host)) {
    throw new Error(
      `Por seguridad, solo se admiten bases de datos locales o de CI (host: ${host})`,
    );
  }
}

export async function listarMigraciones() {
  const dir = join(raiz, 'supabase', 'migrations');
  return (await readdir(dir))
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => join(dir, f));
}

export async function comprobarBdNueva(nombre) {
  comprobarHostLocal();
  if (!/^[a-z0-9_]+$/.test(nombre)) throw new Error(`Nombre de base de datos no válido: ${nombre}`);
  const admin = new pg.Client({ connectionString: URL_ADMIN });
  try {
    await admin.connect();
    if ((await admin.query('select 1 from pg_database where datname = $1', [nombre])).rowCount)
      throw new Error('La base de restauración ya existe; no se borra ni se reutiliza');
  } finally {
    await admin.end();
  }
}

export async function prepararBd(nombre, { recrear = true } = {}) {
  comprobarHostLocal();
  if (!/^[a-z0-9_]+$/.test(nombre)) throw new Error(`Nombre de base de datos no válido: ${nombre}`);

  const admin = new pg.Client({ connectionString: URL_ADMIN });
  await admin.connect();
  try {
    // restaurar usa recrear:false: CREATE falla si existe, incluso si apareció tras el chequeo.
    if (recrear) await admin.query(`drop database if exists ${nombre} with (force)`);
    await admin.query(`create database ${nombre}`);
  } finally {
    await admin.end();
  }

  const cliente = new pg.Client({ connectionString: urlParaBd(nombre) });
  await cliente.connect();
  try {
    const archivos = [
      join(raiz, 'supabase', 'pruebas', 'entorno-supabase.sql'),
      ...(await listarMigraciones()),
    ];
    for (const archivo of archivos) {
      const sql = await readFile(archivo, 'utf8');
      try {
        await cliente.query('begin');
        await cliente.query(sql);
        await cliente.query('commit');
      } catch (error) {
        await cliente.query('rollback');
        throw new Error(`Error al aplicar ${archivo.replace(raiz + '/', '')}: ${error.message}`);
      }
    }
    return archivos.length;
  } finally {
    await cliente.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const nombre = process.argv[2] ?? 'gsb_desarrollo';
  prepararBd(nombre)
    .then((n) => console.log(`Base de datos "${nombre}" preparada: ${n} archivos SQL aplicados.`))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
