/** Normaliza una ruta para compararla: sin barra final (salvo la raíz). */
export function normalizarRuta(ruta: string): string {
  if (!ruta || ruta === '/') return '/';
  return ruta.replace(/\/+$/, '') || '/';
}

/** Indica si `actual` corresponde a la página de `href`. */
export function esRutaActual(href: string, actual: string | null | undefined): boolean {
  if (actual == null) return false;
  return normalizarRuta(href) === normalizarRuta(actual);
}
