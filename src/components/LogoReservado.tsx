type Props = { className?: string };

/**
 * ESPACIO RESERVADO para el logotipo oficial de Vecinos por Guadarrama (VXG).
 *
 * No dibujar, aproximar ni inventar el logotipo. Cuando VXG facilite el archivo oficial
 * (preferiblemente SVG), sustituir este componente por la imagen con su texto alternativo.
 * Ver docs/decisiones/ADR-0006-logotipo-y-marca.md.
 */
export function LogoReservado({ className = '' }: Props) {
  return (
    <span
      role="img"
      aria-label="Espacio reservado para el logotipo de Vecinos por Guadarrama"
      data-testid="logo-reservado"
      className={`inline-flex size-12 shrink-0 items-center justify-center rounded-md border-2 border-dashed border-borde bg-blanco p-1 text-center text-[0.625rem] leading-tight font-semibold text-tinta-suave sm:size-14 ${className}`}
    >
      <span aria-hidden="true">Logo VXG</span>
    </span>
  );
}
