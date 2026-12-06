#!/usr/bin/env node
/**
 * Comprueba DESDE FUERA si la recepción de incidencias está abierta o cerrada (GSB-124), sin
 * registrar nada. Ver docs/procedimiento-apertura-cierre.md.
 *
 *  · Servidor: envía a `enviar-incidencia` un POST con un cuerpo NO VÁLIDO (texto plano). Nunca
 *    se envían datos de una incidencia, así que nunca se puede crear ninguna.
 *      - 503 + «recepción … cerrada»  → CERRADA (el cierre actúa antes de leer el envío);
 *      - 400 «Formato de envío no válido» → ABIERTA (la función llegó a leer el cuerpo y lo
 *        rechazó por inválido, sin tocar la base de datos);
 *      - cualquier otra respuesta → DESCONOCIDO.
 *  · Web: descarga /comunicar/ y mira si muestra el formulario o el aviso de recepción cerrada.
 *
 * Uso: node scripts/verificar-recepcion.mjs [--esperado cerrada|abierta]
 * Salida 0 si el servidor y la web coinciden con lo esperado (o, sin --esperado, si son coherentes).
 */
const FUNCIONES =
  process.env.GSB_URL_FUNCIONES ?? 'https://gfijpxokvfbekuqxyjgm.supabase.co/functions/v1';
const WEB = (process.env.GSB_URL_WEB ?? 'https://barreras.vecinosporguadarrama.es').replace(
  /\/$/,
  '',
);
// Clave PÚBLICA (publishable) de la web: no es un secreto, va en el código de la página.
const CLAVE_PUBLICA =
  process.env.GSB_CLAVE_PUBLICA ?? 'sb_publishable_Sb6G45jo4ogfdNTu3t3Ryw_is4CdzE_';

export function interpretarServidor(estado, cuerpo) {
  const error = typeof cuerpo?.error === 'string' ? cuerpo.error : '';
  if (estado === 503 && /recepci[óo]n.*cerrada/i.test(error)) return 'cerrada';
  if (estado === 400 && /formato de env[íi]o no v[áa]lido/i.test(error)) return 'abierta';
  return 'desconocido';
}

export function interpretarWeb(html) {
  const cerrada = /Recepci[óo]n temporalmente cerrada/.test(html);
  const formulario = /<form[\s>]/.test(html);
  if (cerrada && !formulario) return 'cerrada';
  if (formulario && !cerrada) return 'abierta';
  return 'desconocido';
}

async function main() {
  const i = process.argv.indexOf('--esperado');
  const esperado = i > 0 ? process.argv[i + 1] : null;

  const r = await fetch(`${FUNCIONES}/enviar-incidencia`, {
    method: 'POST',
    headers: { apikey: CLAVE_PUBLICA, 'Content-Type': 'text/plain', Origin: WEB },
    body: 'comprobacion-de-estado-no-es-un-envio',
  });
  const cuerpo = await r.json().catch(() => null);
  const servidor = interpretarServidor(r.status, cuerpo);

  const w = await fetch(`${WEB}/comunicar/`);
  // La página es una exportación estática: el aviso o el formulario están en el HTML inicial.
  const web = w.ok ? interpretarWeb(await w.text()) : 'desconocido';

  console.log(`Fecha: ${new Date().toISOString()}`);
  console.log(`Servidor (enviar-incidencia): HTTP ${r.status} → ${servidor.toUpperCase()}`);
  console.log(`Web (${WEB}/comunicar/): HTTP ${w.status} → ${web.toUpperCase()}`);
  const ok = esperado ? servidor === esperado && web === esperado : servidor === web;
  console.log(ok ? 'RESULTADO: CORRECTO' : 'RESULTADO: NO COINCIDE — revisar antes de continuar');
  process.exitCode = ok ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
