#!/usr/bin/env node
/**
 * Servidor estático mínimo que reproduce el comportamiento de GitHub Pages:
 * sirve `out/` bajo la ruta base y devuelve `404.html` para rutas inexistentes.
 * Uso: node scripts/serve-static.mjs [--port 4173]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const portIndex = args.indexOf('--port');
const port = Number(portIndex >= 0 ? args[portIndex + 1] : 4173);
const rawBase = process.env.NEXT_PUBLIC_BASE_PATH ?? '/guadarrama-sin-barreras';
const basePath = rawBase === '/' ? '' : rawBase.replace(/\/+$/, '');
const root = resolve('out');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

async function tryFile(path) {
  try {
    const s = await stat(path);
    if (s.isDirectory()) return tryFile(join(path, 'index.html'));
    return path;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    // URI mal formada (p. ej. "%E0%A4%A"): responder 400 en lugar de tumbar el servidor.
    res.writeHead(400);
    return res.end();
  }

  if (basePath && pathname === '/') {
    res.writeHead(302, { Location: `${basePath}/` });
    return res.end();
  }
  if (basePath && pathname === basePath) {
    res.writeHead(301, { Location: `${basePath}/` });
    return res.end();
  }
  if (basePath && !pathname.startsWith(`${basePath}/`)) {
    pathname = '/__no_existe__';
  } else {
    pathname = pathname.slice(basePath.length);
  }

  const target = normalize(join(root, pathname));
  // Evita salir de out/ (incluidas carpetas hermanas como "out-otra" mediante "..").
  if (target !== root && !target.startsWith(root + sep)) {
    res.writeHead(400);
    return res.end();
  }

  const file = await tryFile(target);
  if (file) {
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    return res.end(await readFile(file));
  }
  const notFound = await tryFile(join(root, '404.html'));
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  return res.end(notFound ? await readFile(notFound) : 'No encontrado');
}).listen(port, '127.0.0.1', () => {
  console.log(`Sirviendo out/ en http://127.0.0.1:${port}${basePath}/`);
});
