/**
 * Utilidades puras de la moderación (GSB-073: P-30, P-34 y retirada de publicaciones).
 * Pruebas en tests/unit/moderacion.test.ts.
 */

/** Estados en los que una incidencia es pública (gsb.estados_publicos()). */
export const ESTADOS_PUBLICOS = [
  'publicada',
  'documentada',
  'comunicada',
  'en_proceso',
  'solucionada',
] as const;

/** Longitud mínima del motivo de una retirada (api.retirar_publicacion). */
export const MOTIVO_RETIRADA_MIN = 10;

/** Comentario mínimo de un cambio de estado (api.cambiar_estado). */
export const COMENTARIO_MIN = 3;

/**
 * Confirmación explícita (P-30): la persona debe escribir el código de la incidencia.
 * Se ignoran mayúsculas y espacios en los extremos; nada más.
 */
export function codigoConfirmado(escrito: string, codigo: string): boolean {
  return escrito.trim().toUpperCase() === codigo.trim().toUpperCase() && codigo.trim() !== '';
}

/** La función de la API no existe todavía en el servidor (migración sin aplicar). */
export function esFuncionInexistente(e: unknown): boolean {
  const err = (e ?? {}) as { code?: string; message?: string };
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    /Could not find the function/i.test(err.message ?? '')
  );
}

type FotoMinima = { estado_moderacion: string; ruta_cuarentena: string };

/** Rutas públicas de las fotos aprobadas (la ruta pública coincide con la de cuarentena). */
export function rutasPublicas(fotos: readonly FotoMinima[]): string[] {
  return fotos.filter((f) => f.estado_moderacion === 'aprobada').map((f) => f.ruta_cuarentena);
}

/** Nombre legible de un estado. */
export function nombreEstado(estado: string): string {
  return (
    (
      {
        pendiente_revision: 'pendiente de revisión',
        publicada: 'publicada',
        documentada: 'documentada',
        comunicada: 'comunicada al Ayuntamiento',
        en_proceso: 'en proceso',
        solucionada: 'solucionada',
        rechazada: 'rechazada',
        duplicada: 'duplicada',
      } as Record<string, string>
    )[estado] ?? estado
  );
}
