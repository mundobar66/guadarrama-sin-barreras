/**
 * Utilidades de la sección «Equipo» del panel (P-31, GSB-095). Funciones puras, probadas en
 * tests/unit/equipo.test.ts. La autorización real la hacen api.asignar_rol y api.revocar_rol.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function esIdentificadorUsuario(v: string): boolean {
  return UUID.test(v.trim().toLowerCase());
}

/** La confirmación son los 8 primeros caracteres del identificador (sin distinguir mayúsculas). */
export function confirmacionEquipoValida(uuid: string, escrito: string): boolean {
  const u = uuid.trim().toLowerCase();
  return esIdentificadorUsuario(u) && escrito.trim().toLowerCase() === u.slice(0, 8);
}

/** Mensajes en español para los errores de asignar_rol y revocar_rol. */
export function mensajeErrorEquipo(e: unknown): string {
  const err = (e ?? {}) as { code?: string; message?: string };
  const m = err.message ?? '';
  if (/propio rol|propio acceso/i.test(m)) return 'No puedes cambiar ni revocar tu propio acceso.';
  if (err.code === '23503') {
    return 'No existe ninguna cuenta con ese identificador. Cópialo de nuevo desde Supabase.';
  }
  if (err.code === 'P0002' || /no tiene un rol activo/i.test(m)) {
    return 'Esa cuenta no tiene ningún rol activo.';
  }
  if (/aal2|multifactor/i.test(m)) {
    return 'Necesitas haber entrado con tu código de verificación (segundo factor).';
  }
  if (err.code === '42501') return 'Solo la administración puede gestionar el equipo.';
  return 'No se ha podido completar la operación. Inténtalo de nuevo.';
}
