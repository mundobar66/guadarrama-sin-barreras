#!/usr/bin/env node
/**
 * GSB-204 · Decide si el flujo «Copia de seguridad» puede copiar. Evita activaciones prematuras.
 *
 * La copia SOLO se hace si se cumplen a la vez:
 *   1. la variable del repositorio `GSB_COPIAS = ensayo` (solo ejecución manual) o `activadas`
 *      (manual y calendario), con la autorización correspondiente;
 *   2. la configuración completa del entorno `copias-seguridad` (los dos secretos y la variable
 *      `GSB_COPIA_CLAVE_ID`);
 *   3. Privacidad ya informa de las copias (`copiasCifradasDesde` no es null en src/config/legal.ts);
 *   4. no existe ningún secreto del sistema anterior (frase o claves S3).
 *   5. el evento es workflow_dispatch o schedule y la referencia es refs/heads/main.
 *
 * En modo ensayo, schedule omite la copia con un aviso: la primera copia manual permite probar
 * la recuperación sin habilitar el calendario. La configuración se exige al intento manual.
 * Un evento desconocido o una referencia distinta nunca habilitan una copia.
 *
 * Sin nada configurado, termina en verde con un aviso, que es el estado actual. Cualquier
 * configuración a medias o sin las condiciones anteriores termina en ROJO, para que se vea. Nunca
 * recibe ni imprime el valor de un secreto: solo si existe (true/false).
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * @param {{ hayAntiguos: boolean, hayBd: boolean, hayFotos: boolean, hayClaveId: boolean,
 *           activacion: string, privacidadActualizada: boolean,
 *           evento: string, referencia: string }} e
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
  if (!['ensayo', 'activadas'].includes(e.activacion)) {
    if (algunaConfiguracion) {
      return {
        activa: false,
        error:
          'Hay configuración de copias, pero falta la activación expresa (GSB_COPIAS = ensayo para la prueba manual o activadas para el calendario). No se copia nada (docs/copias-de-seguridad.md, «Activación»).',
      };
    }
    return {
      activa: false,
      aviso:
        'Copias sin activar: no hay configuración ni activación expresa (docs/copias-de-seguridad.md).',
    };
  }
  if (!['workflow_dispatch', 'schedule'].includes(e.evento)) {
    return { activa: false, error: 'Evento no autorizado para ejecutar copias.' };
  }
  if (e.referencia !== 'refs/heads/main') {
    return { activa: false, error: 'Las copias solo se ejecutan desde refs/heads/main.' };
  }
  if (e.activacion === 'ensayo' && e.evento === 'schedule') {
    return {
      activa: false,
      aviso:
        'Modo ENSAYO: ensayo manual pendiente de validación; calendario deshabilitado. No se crea ninguna copia automática.',
    };
  }
  if (!configuracionCompleta) {
    return {
      activa: false,
      error:
        'La configuración del entorno copias-seguridad está incompleta (dos secretos y GSB_COPIA_CLAVE_ID).',
    };
  }
  if (!e.privacidadActualizada) {
    return {
      activa: false,
      error:
        'Privacidad todavía no informa de las copias (copiasCifradasDesde = null en src/config/legal.ts). Publica antes ese cambio.',
    };
  }
  return e.activacion === 'ensayo'
    ? {
        activa: true,
        aviso:
          'ENSAYO MANUAL autorizado: se crea una copia cifrada para validar su restauración. Calendario deshabilitado; las copias automáticas siguen sin activar.',
      }
    : { activa: true };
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
    evento: process.env.GSB_COPIA_EVENTO ?? '',
    referencia: process.env.GSB_COPIA_REF ?? '',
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
