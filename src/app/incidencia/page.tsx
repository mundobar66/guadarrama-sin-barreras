import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FichaIncidencia } from '@/components/incidencias/FichaIncidencia';

export const metadata: Metadata = { title: 'Ficha de incidencia' };

/**
 * Ficha pública de una incidencia: /incidencia/?id=GSB-AAAA-NNNNNN
 * (exportación estática: el código se lee en el navegador, ver ADR-0001).
 */
export default function PaginaIncidencia() {
  return (
    <div className="contenedor py-8 md:py-10">
      <Suspense
        fallback={
          <h1 className="text-3xl font-bold text-azul-900 md:text-4xl">Ficha de incidencia</h1>
        }
      >
        <FichaIncidencia />
      </Suspense>
    </div>
  );
}
