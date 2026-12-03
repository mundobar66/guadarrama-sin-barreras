'use client';

import dynamic from 'next/dynamic';
import type { PropsMapa } from './MapaIncidencias';

/** Leaflet necesita el navegador: se carga solo en el cliente (ssr: false). */
export const MapaCargable = dynamic<PropsMapa>(() => import('./MapaIncidencias'), {
  ssr: false,
  loading: () => (
    <div className="mapa-leaflet flex items-center justify-center bg-azul-50" role="status">
      Cargando el mapa…
    </div>
  ),
});
