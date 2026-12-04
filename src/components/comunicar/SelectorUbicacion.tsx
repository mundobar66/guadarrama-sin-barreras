'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { CENTRO_MAPA, LIMITES_MUNICIPIO } from '@/lib/incidencias/catalogos';

export type ControlSelector = {
  /** Coordenadas del centro visible del mapa (donde apunta la cruz). */
  centro(): { lat: number; lng: number } | null;
  /** Centra el mapa en un punto (por ejemplo, tras usar el GPS). */
  irA(lat: number, lng: number): void;
};

type Props = {
  seleccion: { lat: number; lng: number } | null;
  etiqueta: string;
  idDescripcion: string;
  /** Recibe el control del mapa cuando está listo (y `null` al desmontarse). */
  alListo: (control: ControlSelector | null) => void;
};

const ATRIBUCION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a>';

/**
 * Mapa para elegir la ubicación SIN ARRASTRAR (WCAG 2.5.7): el mapa se mueve con las flechas
 * del teclado, el zoom con los botones o las teclas + y −, y una cruz fija marca el centro.
 * El formulario ofrece además «Usar mi ubicación» y una referencia textual del lugar.
 */
export default function SelectorUbicacion({ seleccion, etiqueta, idDescripcion, alListo }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const marcador = useRef<L.Marker | null>(null);

  useEffect(() => {
    alListo({
      centro() {
        const c = mapa.current?.getCenter();
        return c ? { lat: c.lat, lng: c.lng } : null;
      },
      irA(lat, lng) {
        mapa.current?.setView([lat, lng], Math.max(mapa.current.getZoom(), 17));
      },
    });
    return () => alListo(null);
  }, [alListo]);

  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const m = L.map(contenedor.current, {
      center: CENTRO_MAPA,
      zoom: 14,
      minZoom: 12,
      maxZoom: 19,
      maxBounds: L.latLngBounds(
        [LIMITES_MUNICIPIO.latMin - 0.02, LIMITES_MUNICIPIO.lngMin - 0.03],
        [LIMITES_MUNICIPIO.latMax + 0.02, LIMITES_MUNICIPIO.lngMax + 0.03],
      ),
      zoomControl: false,
      zoomAnimation: !sinMovimiento,
      fadeAnimation: !sinMovimiento,
      inertia: !sinMovimiento,
      scrollWheelZoom: false,
      keyboard: true,
      keyboardPanDelta: 60,
    });
    L.control
      .zoom({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar', position: 'topright' })
      .addTo(m);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: ATRIBUCION,
      crossOrigin: true,
    }).addTo(m);
    const el = m.getContainer();
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', etiqueta);
    el.setAttribute('aria-describedby', idDescripcion);
    el.querySelectorAll('.leaflet-control-zoom a').forEach((a) => a.setAttribute('role', 'button'));
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      marcador.current = null;
    };
  }, [etiqueta, idDescripcion]);

  // Marcador de la ubicación elegida.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    marcador.current?.remove();
    marcador.current = null;
    if (seleccion) {
      marcador.current = L.marker([seleccion.lat, seleccion.lng], {
        icon: L.divIcon({
          html: '<span class="marcador-eleccion" aria-hidden="true"></span>',
          className: 'contenedor-marcador',
          iconSize: L.point(28, 28),
          iconAnchor: L.point(14, 14),
        }),
        keyboard: false,
        interactive: false,
      }).addTo(m);
    }
  }, [seleccion]);

  return (
    <div className="relative">
      <div ref={contenedor} className="mapa-leaflet h-[320px] md:h-[400px]" />
      {/* Cruz fija en el centro: señala el punto que se elegirá con «Usar el centro del mapa». */}
      <span className="cruz-centro" aria-hidden="true" />
    </div>
  );
}
