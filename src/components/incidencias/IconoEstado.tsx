import { INFO_ESTADOS } from '@/lib/incidencias/catalogos';
import type { EstadoPublico } from '@/lib/incidencias/tipos';

/** Icono del estado: círculo de color con un pictograma blanco. Decorativo (va con texto). */
export function IconoEstado({
  estado,
  className = 'size-6',
}: {
  estado: EstadoPublico;
  className?: string;
}) {
  const info = INFO_ESTADOS[estado];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border-2 border-blanco ring-1 ring-tinta ${info.clase} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[85%]"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {estado === 'en_proceso' && <circle cx="12" cy="12" r="6.5" strokeWidth="2" />}
        <path d={info.icono} />
      </svg>
    </span>
  );
}

/** Estado con icono y nombre (el color nunca transmite la información por sí solo). */
export function EtiquetaEstado({ estado }: { estado: EstadoPublico }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold">
      <IconoEstado estado={estado} />
      <span>
        <span className="sr-only">Estado: </span>
        {INFO_ESTADOS[estado].nombre}
      </span>
    </span>
  );
}

/** HTML del marcador del mapa (mismo diseño que IconoEstado). Solo contenido estático. */
export function htmlMarcador(estado: EstadoPublico): string {
  const info = INFO_ESTADOS[estado];
  const reloj = estado === 'en_proceso' ? '<circle cx="12" cy="12" r="6.5" stroke-width="2"/>' : '';
  return `<span class="marcador-incidencia ${info.clase}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${reloj}<path d="${info.icono}"/></svg></span>`;
}
