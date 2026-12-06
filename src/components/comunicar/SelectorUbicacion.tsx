'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { CENTRO_MAPA, LIMITES_MUNICIPIO } from '@/lib/incidencias/catalogos';

export type ControlSelector = {
  /** Coordenadas del centro visible del mapa (donde apunta la cruz). */
  centro(): { lat: number; lng: number } | null;
  /** Centra el mapa en un punto (por ejemplo, tras usar el GPS o elegir una dirección). */
  irA(lat: number, lng: number, zoom?: number): void;
};

type Props = {
  seleccion: { lat: number; lng: number } | null;
  etiqueta: string;
  idDescripcion: string;
  /** Recibe el control del mapa cuando está listo (y `null` al desmontarse). */
  alListo: (control: ControlSelector | null) => void;
  /** Se llama al tocar (o pulsar) un punto del mapa o al soltar el marcador tras arrastrarlo. */
  alElegir: (lat: number, lng: number, origen: string) => void;
};

const ATRIBUCION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a>';

/**
 * Mapa para elegir la ubicación (GSB-182):
 *  · tocar o pulsar un punto del mapa lo elige y coloca allí el marcador;
 *  · el marcador se puede arrastrar para afinar, pero NUNCA hace falta arrastrar (WCAG 2.5.7):
 *    el mapa se mueve con las flechas del teclado, el zoom con los botones o las teclas + y −,
 *    y una cruz fija marca el centro para «Usar el centro del mapa».
 * El formulario ofrece además el buscador de direcciones, «Usar mi ubicación» y una referencia
 * textual del lugar (que no sustituye a las coordenadas).
 */
export default function SelectorUbicacion({
  seleccion,
  etiqueta,
  idDescripcion,
  alListo,
  alElegir,
}: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const marcador = useRef<L.Marker | null>(null);
  // La función de elección cambia en cada render del formulario: se guarda en una referencia
  // para no volver a crear el mapa.
  const elegirRef = useRef(alElegir);
  // Ubicación ya elegida (dirección o GPS) ANTES de que el mapa termine de cargarse: el mapa
  // nace centrado en ella en lugar de en el centro del municipio (GSB-182).
  const seleccionAlCrear = useRef(seleccion);
  useEffect(() => {
    elegirRef.current = alElegir;
    seleccionAlCrear.current = seleccion;
  }, [alElegir, seleccion]);

  useEffect(() => {
    alListo({
      centro() {
        const c = mapa.current?.getCenter();
        return c ? { lat: c.lat, lng: c.lng } : null;
      },
      irA(lat, lng, zoom = 17) {
        // Salto directo, sin animación: menos movimiento en pantalla y respuesta inmediata.
        mapa.current?.setView([lat, lng], Math.max(mapa.current.getZoom(), zoom), {
          animate: false,
        });
      },
    });
    return () => alListo(null);
  }, [alListo]);

  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const sinMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const inicial = seleccionAlCrear.current;
    const m = L.map(contenedor.current, {
      center: inicial ? [inicial.lat, inicial.lng] : CENTRO_MAPA,
      zoom: inicial ? 17 : 14,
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
    // Tocar (móvil) o pulsar (ratón) un punto lo elige. Leaflet no emite «click» al terminar un
    // desplazamiento con el dedo, así que mover el mapa no elige nada por accidente.
    m.on('click', (e: L.LeafletMouseEvent) =>
      elegirRef.current(e.latlng.lat, e.latlng.lng, 'tocando el mapa'),
    );
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      marcador.current = null;
    };
  }, [etiqueta, idDescripcion]);

  // Marcador de la ubicación elegida: se crea una vez y después solo se mueve.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    if (!seleccion) {
      marcador.current?.remove();
      marcador.current = null;
      return;
    }
    if (marcador.current) {
      marcador.current.setLatLng([seleccion.lat, seleccion.lng]);
      return;
    }
    const nuevo = L.marker([seleccion.lat, seleccion.lng], {
      icon: L.divIcon({
        html: '<span class="marcador-eleccion" aria-hidden="true"></span>',
        className: 'contenedor-marcador',
        iconSize: L.point(36, 36),
        iconAnchor: L.point(18, 18),
      }),
      draggable: true,
      autoPan: true,
      // Fuera del orden de tabulación: con teclado se usa «Usar el centro del mapa».
      keyboard: false,
      title: 'Ubicación elegida (puedes arrastrarla para afinar)',
    }).addTo(m);
    nuevo.on('dragend', () => {
      const p = nuevo.getLatLng();
      elegirRef.current(p.lat, p.lng, 'moviendo el marcador');
    });
    marcador.current = nuevo;
  }, [seleccion]);

  return (
    <div className="relative">
      <div ref={contenedor} className="mapa-leaflet h-[320px] md:h-[400px]" />
      {/* Cruz fija en el centro: señala el punto que se elegirá con «Usar el centro del mapa». */}
      <span className="cruz-centro" aria-hidden="true" />
    </div>
  );
}
