# ADR-0007 · Sin analítica, sin recursos de terceros y sin indexar durante el desarrollo

- **Estado:** Aceptada (GSB-002) · **Fecha:** 03/12/2026

## Decisión

- No hay analítica.
- Fuentes del sistema: no se usa Google Fonts ni ninguna CDN externa, así que no se conecta con
  terceros en F0.
- `robots: noindex, nofollow` mientras `sitio.enDesarrollo` sea `true`, para que la versión en
  desarrollo no aparezca en los buscadores.
- No se usan cookies.

## Consecuencias

En F2, las teselas de OpenStreetMap son la primera conexión con terceros. Habrá que
mencionarlas en la política de privacidad.

## Actualización F2 (GSB-010)

- El mapa descarga teselas de `tile.openstreetmap.org` en cuanto se muestra. El navegador del
  visitante envía su IP a la OSM Foundation (Reino Unido). Se informa en la propia portada y en
  la página de accesibilidad. La política de privacidad completa queda para la F5.
- Las peticiones a la API de datos se hacen con `credentials: 'omit'` y `referrerPolicy: 'no-referrer'`.
- Sigue sin haber analítica ni cookies.
- **Pendiente (P-19):** revisar con VXG si basta con informar o si el mapa debe cargarse tras una
  acción del usuario. Revisar también la política de uso de teselas de OSM, que no admite tráfico
  intenso, y la alternativa de un proveedor propio o comercial si el tráfico crece.
