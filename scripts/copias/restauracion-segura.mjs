/** Barreras para una restauración de prueba: nunca recrear una base ni sobrescribir archivos. */
import { existsSync, lstatSync } from 'node:fs';
import { dirname, parse, resolve } from 'node:path';

export function validarConexionRestauracion(valor) {
  if (!valor)
    throw new Error('restaurar exige DATABASE_URL explícita de un PostgreSQL local desechable');
  let url;
  try {
    url = new URL(valor);
  } catch {
    throw new Error('DATABASE_URL de restauración no es válida');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.search ||
    url.hash ||
    url.pathname !== '/postgres'
  )
    throw new Error(
      'restaurar solo admite DATABASE_URL con IP loopback literal, base postgres y sin parámetros ni fragmento',
    );
  return url;
}

export function validarDestinoRestauracion(valor) {
  const destino = resolve(valor);
  if (existsSync(destino))
    throw new Error('el destino de restauración ya existe; no se sobrescribe');
  let tramo = destino;
  while (tramo !== parse(tramo).root) {
    // lstat también detecta enlaces rotos, que existsSync considera ausentes.
    try {
      const estado = lstatSync(tramo);
      if (estado.isSymbolicLink())
        throw new Error('el destino de restauración o sus padres contienen un enlace simbólico');
      if (!estado.isDirectory()) throw new Error('el padre del destino no es un directorio');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    tramo = dirname(tramo);
  }
  if (!existsSync(dirname(destino)))
    throw new Error('el padre del destino de restauración debe existir');
  return destino;
}

export function validarMigracionesRestauracion(anotadas, presentes) {
  if (
    !Array.isArray(anotadas) ||
    anotadas.length !== presentes.length ||
    anotadas.some((nombre, i) => nombre !== presentes[i])
  )
    throw new Error(
      'las migraciones del repositorio no coinciden con la copia; usar su commit de origen o revisar una recuperación específica',
    );
}
