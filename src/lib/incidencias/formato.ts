const formatoFecha = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Madrid',
});

/** Fecha legible en español («3 de diciembre de 2026»). */
export function fechaLegible(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? '' : formatoFecha.format(d);
}

/** Valor para el atributo datetime de <time>. */
export function fechaIso(iso: string | null): string | undefined {
  if (!iso) return undefined;
  return iso.length === 10 ? iso : iso.slice(0, 10);
}
