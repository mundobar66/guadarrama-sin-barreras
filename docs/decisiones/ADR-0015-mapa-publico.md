# ADR-0015 · Mapa público con Leaflet y listado equivalente

- **Estado:** Propuesta (F2, pendiente de revisión) · **Fecha:** 03/12/2026

## Decisión

- **Mapa:**
  - Leaflet 1.9 con teselas de OpenStreetMap y el plugin `leaflet.markercluster` 1.5 para agrupar marcadores (la 2.0 es para Leaflet 2).
  - Se carga como componente de cliente con `next/dynamic` (`ssr: false`).
  - No se usa `react-leaflet`, para tener menos dependencias y control directo de la accesibilidad.
- **Datos:**
  - Se consultan las funciones RPC públicas de la F1 (`api.incidencias_publicas` y `api.incidencia_publica`) mediante `fetch` a PostgREST, con la clave pública `anon` y la cabecera `Content-Profile: api`.
  - No se usa `supabase-js`: la parte pública no lo necesita.
  - Configuración: `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Si no están definidas, como ahora (P-12), el mapa se muestra vacío con un aviso.
- **Validación en el cliente:** toda respuesta se valida antes de mostrarse. Se descartan:
  - códigos sin el formato `GSB-AAAA-NNNNNN`;
  - estados no públicos;
  - coordenadas fuera del municipio;
  - rutas de foto con `..` o caracteres no permitidos.

  El contenido de las ventanas del mapa se construye con nodos DOM, nunca con HTML inyectado.

- **Accesibilidad:**
  - **Listado equivalente** siempre visible, con los mismos filtros (tipo de barrera, estado y personas afectadas), guardados en la URL.
  - Recuento anunciado con `role="status"`.
  - El estado se muestra con **icono y texto**, nunca solo con color.
  - Marcadores y grupos con nombre accesible y manejables con teclado.
  - Controles en español.
  - Sin captura de la rueda del ratón.
  - Sin animaciones con `prefers-reduced-motion`.
  - Botón «Ver en el mapa» en cada elemento del listado, para llegar a un marcador sin arrastrar.
- **Ficha:** `/incidencia/?id=…` (parámetro de consulta, por la exportación estática). Muestra:
  - fotos aprobadas con texto alternativo;
  - actuaciones de VXG y del Ayuntamiento claramente distinguidas («Acreditada documentalmente» solo para las del Ayuntamiento);
  - el historial de estados públicos.

## Consecuencias

- Hasta 2000 incidencias por carga (10 páginas de 200); se avisa si se trunca.
- Los grupos de marcadores no son la vía principal para lectores de pantalla: lo es el listado.
