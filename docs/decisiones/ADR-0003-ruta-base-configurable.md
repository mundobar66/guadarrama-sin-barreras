# ADR-0003 · Ruta base configurable y migración a dominio propio

- **Estado:** Aceptada (GSB-002) · **Fecha:** 03/12/2026

## Decisión

- `basePath` y `assetPrefix` salen de `NEXT_PUBLIC_BASE_PATH` (`src/config/base-path.ts`), con
  valor por defecto `/guadarrama-sin-barreras`. Si vale `''` o `/`, no hay ruta base.
- `trailingSlash: true`, para que cada página sea `ruta/index.html`.
- Los enlaces internos usan siempre `next/link`, nunca la ruta base escrita a mano.
- `scripts/serve-static.mjs` reproduce Pages en local y en CI (ruta base y `404.html`).

## Consecuencias

Migrar a un dominio propio consiste en cambiar una variable en los workflows y añadir `CNAME`
(ver `docs/despliegue.md`).
