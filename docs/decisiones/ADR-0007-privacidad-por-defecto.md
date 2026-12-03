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

En F2, las teselas de OpenStreetMap serán la primera conexión con terceros. Habrá que
mencionarlas en la política de privacidad.
