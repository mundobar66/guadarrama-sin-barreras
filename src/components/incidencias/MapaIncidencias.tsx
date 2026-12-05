'use client';

import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { basePath } from '@/config/base-path';
import { CENTRO_MAPA, INFO_ESTADOS, LIMITES_MUNICIPIO } from '@/lib/incidencias/catalogos';
import type { IncidenciaPublica } from '@/lib/incidencias/tipos';
import { obtenerIncidencia } from '@/lib/incidencias/api';
import { htmlMarcador } from './IconoEstado';

export type PropsMapa = {
  incidencias: readonly IncidenciaPublica[];
  /** Código de la incidencia que hay que mostrar (desde el listado). */
  seleccion?: { codigo: string; vez: number } | null;
  /** Ficha individual: sin agrupación y con un zoom mayor. */
  individual?: boolean;
  etiqueta: string;
  idDescripcion?: string;
};

const ATRIBUCION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">colaboradores de OpenStreetMap</a>';

function prefiereMenosMovimiento(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/** Detalle público por código: una sola petición por incidencia mientras dure la página. */
const detalles = new Map<string, ReturnType<typeof obtenerIncidencia>>();
function detalleEnCache(codigo: string): ReturnType<typeof obtenerIncidencia> {
  let promesa = detalles.get(codigo);
  if (!promesa) {
    promesa = obtenerIncidencia(codigo);
    promesa.catch(() => detalles.delete(codigo));
    detalles.set(codigo, promesa);
  }
  return promesa;
}

/**
 * Contenido de la ventana emergente, construido con nodos DOM (sin HTML inyectado).
 * `alCrecer` se llama cuando llegan las fotos, para recolocar la ventana y que no se corte.
 */
function contenidoPopup(
  inc: IncidenciaPublica,
  individual: boolean,
  alCrecer: () => void,
): HTMLElement {
  const div = document.createElement('div');
  div.className = 'popup-incidencia';
  const titulo = document.createElement('p');
  titulo.className = 'popup-titulo';
  titulo.textContent = inc.titulo;
  const estado = document.createElement('p');
  estado.textContent = `Estado: ${INFO_ESTADOS[inc.estado].nombre} · ${inc.codigo}`;
  div.append(titulo, estado);
  if (inc.referenciaLugar) {
    const lugar = document.createElement('p');
    lugar.textContent = inc.referenciaLugar;
    div.append(lugar);
  }
  const descripcion = document.createElement('p');
  descripcion.className = 'popup-descripcion';
  descripcion.textContent =
    inc.descripcion.length > 280 ? `${inc.descripcion.slice(0, 277).trimEnd()}…` : inc.descripcion;
  div.append(descripcion);
  // Fotografías aprobadas: se cargan al abrir la ventana (solo las públicas y moderadas).
  const fotos = document.createElement('div');
  fotos.className = 'popup-fotos';
  div.append(fotos);
  void detalleEnCache(inc.codigo)
    .then((detalle) => {
      const lista = detalle?.fotos.slice(0, 2) ?? [];
      for (const foto of lista) {
        const img = document.createElement('img');
        img.src = foto.url;
        img.alt = foto.textoAlternativo;
        img.loading = 'lazy';
        img.width = 240;
        img.height = 160;
        img.addEventListener('load', alCrecer, { once: true });
        fotos.append(img);
      }
      if (lista.length) alCrecer();
    })
    .catch(() => undefined);
  if (!individual) {
    const enlace = document.createElement('a');
    enlace.href = `${basePath}/incidencia/?id=${encodeURIComponent(inc.codigo)}`;
    enlace.textContent = 'Ver la ficha completa';
    div.append(enlace);
  }
  return div;
}

/** Traduce y completa la accesibilidad de los elementos que crea Leaflet. */
function accesibilizarPopup(e: L.PopupEvent) {
  const boton = e.popup.getElement()?.querySelector('.leaflet-popup-close-button');
  boton?.setAttribute('aria-label', 'Cerrar la ventana de la incidencia');
  boton?.setAttribute('title', 'Cerrar');
}

/**
 * Mapa de incidencias con Leaflet y OpenStreetMap. Es un componente de cliente que se carga
 * con next/dynamic (ssr: false). Su contenido también está en el listado equivalente.
 */
export default function MapaIncidencias({
  incidencias,
  seleccion,
  individual = false,
  etiqueta,
  idDescripcion,
}: PropsMapa) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const grupo = useRef<L.FeatureGroup | null>(null);
  const marcadores = useRef(new Map<string, L.Marker>());
  // Siempre la lista más reciente (el plugin de agrupación se carga de forma asíncrona).
  const ultimas = useRef(incidencias);
  ultimas.current = incidencias;
  const pendiente = useRef<string | null>(null);
  /** Marcador cuya ventana está abierta (para devolverle el foco al cerrarla con Escape). */
  const origenPopup = useRef<L.Marker | null>(null);

  // Creación del mapa (una sola vez).
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const sinMovimiento = prefiereMenosMovimiento();
    const limites = L.latLngBounds(
      [LIMITES_MUNICIPIO.latMin - 0.03, LIMITES_MUNICIPIO.lngMin - 0.05],
      [LIMITES_MUNICIPIO.latMax + 0.03, LIMITES_MUNICIPIO.lngMax + 0.05],
    );
    const m = L.map(contenedor.current, {
      center: CENTRO_MAPA,
      zoom: 13,
      minZoom: 11,
      maxZoom: 19,
      maxBounds: limites,
      zoomControl: false,
      zoomAnimation: !sinMovimiento,
      fadeAnimation: !sinMovimiento,
      markerZoomAnimation: !sinMovimiento,
      inertia: !sinMovimiento,
      // No se captura la rueda del ratón para no atrapar el desplazamiento de la página.
      scrollWheelZoom: false,
      keyboard: true,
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
    m.on('popupopen', accesibilizarPopup);
    m.on('popupclose', () => {
      origenPopup.current = null;
    });

    const el = m.getContainer();
    // Escape cierra la ventana abierta aunque el foco esté en el marcador o dentro de la
    // ventana (Leaflet solo lo atiende con el foco en el contenedor), y devuelve el foco al
    // marcador de origen para que no se pierda al desaparecer la ventana (WCAG 2.1.1, 2.4.3).
    el.addEventListener('keydown', (ev) => {
      const origen = origenPopup.current;
      if (ev.key !== 'Escape' || !origen) return;
      m.closePopup();
      (origen.getElement() as HTMLElement | undefined)?.focus({ preventScroll: true });
    });
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', etiqueta);
    if (idDescripcion) el.setAttribute('aria-describedby', idDescripcion);
    el.querySelectorAll('.leaflet-control-zoom a').forEach((a) => a.setAttribute('role', 'button'));

    mapa.current = m;
    const registro = marcadores.current;

    let cancelado = false;
    (async () => {
      if (individual) {
        grupo.current = L.featureGroup().addTo(m);
      } else {
        // El plugin de agrupación necesita la variable global L.
        (window as unknown as { L: typeof L }).L = L;
        await import('leaflet.markercluster');
        if (cancelado) return;
        grupo.current = L.markerClusterGroup({
          animate: !sinMovimiento,
          animateAddingMarkers: false,
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: true,
          maxClusterRadius: 50,
          iconCreateFunction: (cluster) => {
            const n = cluster.getChildCount();
            return L.divIcon({
              // El nombre accesible va dentro del icono (el plugin recrea los iconos al
              // reagrupar, así que no basta con añadir atributos después). Solo un número.
              html: `<span class="grupo-incidencias"><span aria-hidden="true">${n}</span><span class="sr-only">Grupo de ${n} incidencias. Pulsa para acercar el mapa.</span></span>`,
              className: 'contenedor-grupo',
              iconSize: L.point(40, 40),
            });
          },
        }).addTo(m);
      }
      pintarMarcadores();
      mostrarSeleccion();
    })();

    return () => {
      cancelado = true;
      m.remove();
      mapa.current = null;
      grupo.current = null;
      registro.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el mapa se crea una sola vez
  }, []);

  function pintarMarcadores() {
    const g = grupo.current;
    const m = mapa.current;
    if (!g || !m) return;
    g.clearLayers();
    marcadores.current.clear();
    for (const inc of ultimas.current) {
      const nombre = `${inc.titulo}. Estado: ${INFO_ESTADOS[inc.estado].nombre}.`;
      const marcador = L.marker([inc.lat, inc.lng], {
        icon: L.divIcon({
          html: htmlMarcador(inc.estado),
          className: 'contenedor-marcador',
          iconSize: L.point(32, 32),
          iconAnchor: L.point(16, 16),
          popupAnchor: L.point(0, -16),
        }),
        title: nombre,
        keyboard: true,
        riseOnHover: true,
      });
      marcador.on('add', () => marcador.getElement()?.setAttribute('aria-label', nombre));
      marcador.on('popupopen', () => {
        origenPopup.current = marcador;
      });
      marcador.bindPopup(
        () => contenidoPopup(inc, individual, () => marcador.getPopup()?.update()),
        {
          // Margen superior para no tapar los botones de zoom (WCAG 2.5.8).
          autoPanPaddingTopLeft: L.point(24, 110),
          autoPanPaddingBottomRight: L.point(24, 24),
          maxHeight: 240,
        },
      );
      marcadores.current.set(inc.codigo, marcador);
      g.addLayer(marcador);
    }
    const primera = ultimas.current[0];
    if (individual && primera) m.setView([primera.lat, primera.lng], 17);
  }

  // Repintado al cambiar los filtros.
  useEffect(() => {
    pintarMarcadores();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pintarMarcadores lee refs
  }, [incidencias]);

  // Mostrar en el mapa la incidencia elegida en el listado. Si el mapa aún no está listo
  // (el plugin de agrupación se carga de forma asíncrona), la selección queda pendiente y se
  // aplica en cuanto se pintan los marcadores: así no se pierde en dispositivos lentos.
  function mostrarSeleccion() {
    const codigo = pendiente.current;
    const marcador = codigo ? marcadores.current.get(codigo) : undefined;
    const g = grupo.current as (L.FeatureGroup & Partial<L.MarkerClusterGroup>) | null;
    const m = mapa.current;
    if (!marcador || !g || !m) return;
    pendiente.current = null;
    const abrir = () => {
      marcador.openPopup();
      (marcador.getElement() as HTMLElement | undefined)?.focus({ preventScroll: true });
    };
    if (typeof g.zoomToShowLayer === 'function') g.zoomToShowLayer(marcador, abrir);
    else {
      m.setView(marcador.getLatLng(), 18, { animate: !prefiereMenosMovimiento() });
      abrir();
    }
  }

  useEffect(() => {
    if (!seleccion) return;
    pendiente.current = seleccion.codigo;
    mostrarSeleccion();
  }, [seleccion]);

  return (
    <div
      ref={contenedor}
      className={individual ? 'mapa-leaflet mapa-leaflet-individual' : 'mapa-leaflet'}
      data-testid="mapa-leaflet"
    />
  );
}
