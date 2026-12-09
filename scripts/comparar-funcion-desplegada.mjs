#!/usr/bin/env node
/**
 * GSB-204 · Compara el código DESPLEGADO de una Edge Function con el código AUTORIZADO del
 * repositorio, sin secretos ni acceso a Supabase desde aquí.
 *
 * La segunda sesión (la que opera Supabase) obtiene el código desplegado, por ejemplo con
 * `get_edge_function` del MCP o descargándolo del panel, y lo guarda en un archivo local. Después:
 *
 *   node scripts/comparar-funcion-desplegada.mjs --funcion enviar-incidencia \
 *        --archivo /ruta/desplegado-index.ts [--ref 499d446]
 *
 * --ref es la revisión de git con el código autorizado. Por defecto es HEAD; para la versión 5 de
 * enviar-incidencia, la autorizada es 499d446 (GSB-118). La única normalización es CRLF → LF.
 * Salida: SHA-256 de ambos y COINCIDE / NO COINCIDE, con las primeras líneas distintas (código,
 * nunca secretos: las funciones los leen del entorno).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const lf = (s) => s.replace(/\r\n/g, '\n');

export function comparar(autorizado, desplegado) {
  const a = lf(autorizado);
  const d = lf(desplegado);
  const lineasA = a.split('\n');
  const lineasD = d.split('\n');
  const diferencias = [];
  for (let i = 0; i < Math.max(lineasA.length, lineasD.length) && diferencias.length < 10; i++) {
    if (lineasA[i] !== lineasD[i]) {
      diferencias.push({
        linea: i + 1,
        autorizado: lineasA[i] ?? '',
        desplegado: lineasD[i] ?? '',
      });
    }
  }
  return { coincide: a === d, shaAutorizado: sha256(a), shaDesplegado: sha256(d), diferencias };
}

function argumento(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const funcion = argumento('funcion');
  const archivo = argumento('archivo');
  const ref = argumento('ref') ?? 'HEAD';
  if (!funcion || !/^[a-z-]+$/.test(funcion) || !archivo || !/^[0-9A-Za-z._/-]+$/.test(ref)) {
    console.error('Uso: --funcion <nombre> --archivo <ruta> [--ref <revisión git>]');
    process.exit(2);
  }
  const autorizado = execFileSync(
    'git',
    ['show', `${ref}:supabase/functions/${funcion}/index.ts`],
    {
      encoding: 'utf8',
    },
  );
  const r = comparar(autorizado, readFileSync(archivo, 'utf8'));
  console.log(`Función: ${funcion} · referencia autorizada: ${ref}`);
  console.log(`SHA-256 autorizado:  ${r.shaAutorizado}`);
  console.log(`SHA-256 desplegado:  ${r.shaDesplegado}`);
  console.log(r.coincide ? 'RESULTADO: COINCIDE' : 'RESULTADO: NO COINCIDE');
  for (const d of r.diferencias) {
    console.log(
      `  línea ${d.linea}\n    autorizado: ${d.autorizado}\n    desplegado: ${d.desplegado}`,
    );
  }
  process.exit(r.coincide ? 0 : 1);
}
