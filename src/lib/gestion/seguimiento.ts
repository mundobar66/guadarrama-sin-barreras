/**
 * Utilidades puras del seguimiento de incidencias publicadas (GSB-083, fase F4 «Gestión»).
 * Reflejan las reglas de la base de datos; la base de datos sigue siendo la única barrera
 * (supabase/migrations/20261203100100_incidencias.sql y 20261203100300_api.sql).
 * Pruebas en tests/unit/seguimiento.test.ts.
 */

import { mensajeErrorAcceso } from './acceso';

/**
 * Copia literal de gsb.transicion_permitida(). La prueba unitaria la compara con la migración:
 * si la base de datos cambia, la prueba falla.
 */
export const TRANSICIONES: readonly (readonly [string, string])[] = [
  ['pendiente_revision', 'publicada'],
  ['pendiente_revision', 'rechazada'],
  ['pendiente_revision', 'duplicada'],
  ['rechazada', 'pendiente_revision'],
  ['publicada', 'documentada'],
  ['publicada', 'comunicada'],
  ['publicada', 'en_proceso'],
  ['publicada', 'solucionada'],
  ['publicada', 'duplicada'],
  ['documentada', 'comunicada'],
  ['documentada', 'en_proceso'],
  ['documentada', 'solucionada'],
  ['documentada', 'duplicada'],
  ['comunicada', 'en_proceso'],
  ['comunicada', 'solucionada'],
  ['en_proceso', 'comunicada'],
  ['en_proceso', 'solucionada'],
  ['solucionada', 'en_proceso'],
];

/** Estados de seguimiento que el panel ofrece para una incidencia ya publicada, en orden. */
const DESTINOS_SEGUIMIENTO = ['documentada', 'comunicada', 'en_proceso', 'solucionada'] as const;

/**
 * Estados a los que el panel permite pasar una incidencia publicada.
 *
 * · Solo transiciones que acepta gsb.transicion_permitida().
 * · «solucionada» solo si en esta sesión se ha registrado una comprobación «resuelta» (la base de
 *   datos lo exige; el panel no puede consultar las comprobaciones anteriores, ver pendientes).
 * · «duplicada» no se ofrece: necesita indicar la incidencia original y el panel aún no lo permite.
 */
export function estadosSiguientes(
  estado: string,
  { comprobacionResuelta }: { comprobacionResuelta: boolean },
): string[] {
  return DESTINOS_SEGUIMIENTO.filter(
    (destino) =>
      TRANSICIONES.some(([d, h]) => d === estado && h === destino) &&
      (destino !== 'solucionada' || comprobacionResuelta),
  );
}

/** ¿Admite el estado actual pasar a «solucionada» (si hubiera comprobación «resuelta»)? */
export function admiteSolucionada(estado: string): boolean {
  return TRANSICIONES.some(([d, h]) => d === estado && h === 'solucionada');
}

// --- Actuaciones (gsb.actuaciones / api.registrar_actuacion) -------------------------------

export const AUTORES_ACTUACION = ['vxg', 'ayuntamiento'] as const;
export type AutorActuacion = (typeof AUTORES_ACTUACION)[number];

export const DESCRIPCION_ACTUACION_MIN = 5;
export const DESCRIPCION_ACTUACION_MAX = 2000;
export const ACREDITACION_MIN = 3;
export const ACREDITACION_MAX = 500;

export const NOMBRE_AUTOR: Record<AutorActuacion, string> = {
  vxg: 'Vecinos por Guadarrama (VXG)',
  ayuntamiento: 'Ayuntamiento (actuación acreditada)',
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(fecha: string): boolean {
  if (!FECHA.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

export type DatosActuacion = {
  autor: string;
  descripcion: string;
  fecha: string;
  acreditacion: string;
};

/** Valida una actuación con las mismas reglas que la tabla. Devuelve el error o `null`. */
export function validarActuacion(a: DatosActuacion): string | null {
  if (!(AUTORES_ACTUACION as readonly string[]).includes(a.autor)) {
    return 'Indica quién ha realizado la actuación.';
  }
  const descripcion = a.descripcion.trim().length;
  if (descripcion < DESCRIPCION_ACTUACION_MIN || descripcion > DESCRIPCION_ACTUACION_MAX) {
    return `La descripción debe tener entre ${DESCRIPCION_ACTUACION_MIN} y ${DESCRIPCION_ACTUACION_MAX} caracteres.`;
  }
  if (!fechaValida(a.fecha)) return 'Indica una fecha válida.';
  if (a.acreditacion.length > ACREDITACION_MAX) {
    return `La referencia de la acreditación no puede superar ${ACREDITACION_MAX} caracteres.`;
  }
  if (a.autor === 'ayuntamiento' && a.acreditacion.trim().length < ACREDITACION_MIN) {
    return 'Una actuación del Ayuntamiento necesita una referencia verificable (n.º de registro, resolución, documento…).';
  }
  return null;
}

// --- Comprobaciones (gsb.comprobaciones / api.registrar_comprobacion) ----------------------

export const RESULTADOS_COMPROBACION = ['resuelta', 'parcial', 'no_resuelta'] as const;
export const METODOS_COMPROBACION = [
  'visita_presencial',
  'fotografia_despues',
  'acreditacion_ayuntamiento',
] as const;
export const OBSERVACIONES_MAX = 2000;

export const NOMBRE_RESULTADO: Record<string, string> = {
  resuelta: 'Resuelta: la barrera ya no existe',
  parcial: 'Parcial: se ha mejorado, pero sigue habiendo barrera',
  no_resuelta: 'No resuelta: la barrera sigue igual',
};

export const NOMBRE_METODO: Record<string, string> = {
  visita_presencial: 'Visita presencial',
  fotografia_despues: 'Fotografía «después» aprobada',
  acreditacion_ayuntamiento: 'Acreditación del Ayuntamiento',
};

export type DatosComprobacion = {
  resultado: string;
  metodo: string;
  fecha: string;
  observaciones: string;
  foto: string;
};

/** Valida una comprobación con las mismas reglas que la tabla y su disparador. */
export function validarComprobacion(c: DatosComprobacion, hoy: string): string | null {
  if (!(RESULTADOS_COMPROBACION as readonly string[]).includes(c.resultado)) {
    return 'Indica el resultado de la comprobación.';
  }
  if (!(METODOS_COMPROBACION as readonly string[]).includes(c.metodo)) {
    return 'Indica cómo se ha comprobado.';
  }
  if (!fechaValida(c.fecha)) return 'Indica una fecha válida.';
  if (c.fecha > hoy) return 'La fecha de la comprobación no puede ser futura.';
  if (c.metodo === 'fotografia_despues' && c.foto === '') {
    return 'Elige la fotografía «después» que acredita la comprobación.';
  }
  if (c.observaciones.length > OBSERVACIONES_MAX) {
    return `Las observaciones no pueden superar ${OBSERVACIONES_MAX} caracteres.`;
  }
  return null;
}

/** Fecha de hoy (AAAA-MM-DD) en Europe/Madrid, como la comprueba la base de datos. */
export function hoyEnMadrid(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

// --- Errores ----------------------------------------------------------------------------

/** Mensaje en español para un error del panel (API de gestión y, en su defecto, Auth). */
export function mensajeErrorGestion(e: unknown): string {
  const err = (e ?? {}) as { code?: string; message?: string };
  if (err.code === 'GS429') {
    return 'Has alcanzado el límite de consultas de datos de contacto por hora. Inténtalo más tarde.';
  }
  if (err.code === '42501') return 'Tu cuenta no tiene permiso para esta operación.';
  if (err.code === 'P0002' || /Incidencia inexistente/i.test(err.message ?? '')) {
    return 'La incidencia ya no existe. Pulsa «Actualizar».';
  }
  if (/Transición de estado no permitida/i.test(err.message ?? '')) {
    return 'Ese cambio de estado ya no es posible (puede que otra persona la haya cambiado). Pulsa «Actualizar».';
  }
  return mensajeErrorAcceso(e);
}
