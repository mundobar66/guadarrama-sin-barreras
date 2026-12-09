#!/usr/bin/env node
/**
 * GSB-204 · Decide si el flujo «Copia de seguridad» puede copiar. Evita activaciones prematuras.
 *
 * La copia SOLO se hace si se cumplen a la vez:
 *   1. la variable del repositorio `GSB_COPIAS = activadas` (decisión expresa, con autorización);
 *   2. la configuración completa del entorno `copias-seguridad` (los dos secretos y la variable
 *      `GSB_COPIA_CLAVE_ID`);
 *   3. Privacidad ya informa de las copias (`copiasCifradasDesde` no es null en src/config/legal.ts);
 *   4. no existe ningún secreto del sistema anterior (frase o claves S3).
 *
 * Sin nada configurado, termina en verde con un aviso, que es el estado actual. Cualquier
 * configuración a medias o sin las condiciones anteriores termina en ROJO, para que se vea. Nunca
 * recibe ni imprime el valor de un secreto: solo si existe (true/false).
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * @param {{ hayAntiguos: boolean, hayBd: boolean, hayFotos: boolean, hayClaveId: boolean,
 *           activacion: string, privacidadActualizada: boolean }} e
 * @returns {{ activa: boolean, error?: string, aviso?: string }}
 */
export function decidirActivacion(e) {
  if (e.hayAntiguos) {
    return {
      activa: false,
      error:
        'Hay secretos del sistema anterior de copias (frase o claves S3). Bórralos y revoca las claves S3 (docs/copias-de-seguridad.md).',
    };
  }
  const configuradas = [e.hayBd, e.hayFotos, e.hayClaveId];
  const algunaConfiguracion = configuradas.some(Boolean);
  const configuracionCompleta = configuradas.every(Boolean);
  if (e.activacion !== 'activadas') {
    if (algunaConfiguracion) {
      return {
        activa: false,
        error:
          'Hay configuración de copias, pero falta la activación expresa (variable GSB_COPIAS = activadas). No se copia nada (docs/copias-de-seguridad.md, «Activación»).',
      };
    }
    return {
      activa: false,
      aviso:
        'Copias sin activar: no hay configuración ni activación expresa (docs/copias-de-seguridad.md).',
    };
  }
  if (!configuracionCompleta) {
    return {
      activa: false,
      error:
        'GSB_COPIAS = activadas, pero la configuración del entorno copias-seguridad está incompleta (dos secretos y GSB_COPIA_CLAVE_ID).',
    };
  }
  if (!e.privacidadActualizada) {
    return {
      activa: false,
      error:
        'Privacidad todavía no informa de las copias (copiasCifradasDesde = null en src/config/legal.ts). Publica antes ese cambio.',
    };
  }
  return { activa: true };
}

/** true si `copiasCifradasDesde` tiene una fecha (no null) en los datos legales de producción. */
export function privacidadDeclaraCopias(textoLegal) {
  const valores = [...textoLegal.matchAll(/copiasCifradasDesde:\s*(null|'[^']+')\s*,/g)].map(
    (m) => m[1],
  );
  return valores.length === 1 && valores[0] !== 'null';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const si = (n) => process.env[n] === 'true';
  const decision = decidirActivacion({
    hayAntiguos: si('HAY_ANTIGUOS'),
    hayBd: si('HAY_BD'),
    hayFotos: si('HAY_FOTOS'),
    hayClaveId: (process.env.GSB_COPIA_CLAVE_ID ?? '') !== '',
    activacion: process.env.GSB_COPIAS ?? '',
    privacidadActualizada: privacidadDeclaraCopias(readFileSync('src/config/legal.ts', 'utf8')),
  });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `activa=${decision.activa}\n`);
  }
  if (decision.error) {
    console.log(`::error::${decision.error}`);
    process.exit(1);
  }
  console.log(
    decision.aviso ? `::notice::${decision.aviso}` : 'Copias ACTIVADAS: se hace la copia.',
  );
}
