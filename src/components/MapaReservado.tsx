/**
 * ESPACIO RESERVADO para el mapa interactivo (fase F2: Leaflet + OpenStreetMap).
 * Mantiene las proporciones del futuro mapa para que la maqueta de la portada sea estable.
 * No muestra incidencias de ejemplo para no confundirlas con incidencias reales.
 */
export function MapaReservado() {
  return (
    <section
      aria-labelledby="titulo-mapa"
      data-testid="mapa-reservado"
      className="relative flex min-h-[22rem] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-borde bg-azul-50 p-6 text-center md:min-h-[32rem]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-14 text-verde-700"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
        <path d="M9 4v14M15 6v14" />
      </svg>
      <h2 id="titulo-mapa" className="mt-4 text-xl font-bold text-azul-900 md:text-2xl">
        Mapa de barreras de Guadarrama
      </h2>
      <p className="texto-legible mt-2 text-tinta">
        Aquí estará el mapa interactivo de incidencias de todo el término municipal, incluidas
        urbanizaciones y barrios periféricos. Todavía no está disponible.
      </p>
      <p className="texto-legible mt-2 text-sm text-tinta-suave">
        El mapa irá acompañado de un listado accesible con la misma información, para quien no pueda
        o no quiera usar un mapa.
      </p>
    </section>
  );
}
