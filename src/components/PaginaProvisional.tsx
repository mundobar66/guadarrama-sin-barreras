import type { ReactNode } from 'react';

type Props = { titulo: string; entradilla?: string; children?: ReactNode };

/** Plantilla para páginas informativas cuyo contenido definitivo está pendiente. */
export function PaginaProvisional({ titulo, entradilla, children }: Props) {
  return (
    <div className="contenedor py-10 md:py-14">
      <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">{titulo}</h1>
      {entradilla ? <p className="texto-legible mt-4 text-lg">{entradilla}</p> : null}
      <div className="texto-legible mt-6 space-y-4">{children}</div>
      <p className="texto-legible mt-8 rounded-md border-l-4 border-aviso-borde bg-aviso-fondo p-4 text-sm text-aviso-texto">
        Contenido provisional. El texto definitivo lo revisará Vecinos por Guadarrama antes del
        lanzamiento.
      </p>
    </div>
  );
}
