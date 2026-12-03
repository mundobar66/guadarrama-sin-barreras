# ADR-0001 · Next.js con exportación estática en GitHub Pages

- **Estado:** Aceptada (GSB-002) · **Fecha:** 03/12/2026

## Contexto

Se busca un alojamiento gratuito, sin servidor que mantener y que pueda gestionarse desde GitHub.

## Decisión

Next.js 16 (App Router) con `output: 'export'`, desplegado en GitHub Pages con
`actions/deploy-pages`. La lógica de servidor de fases posteriores irá en Supabase (RLS, funciones
SQL y Edge Functions).

## Consecuencias

- No hay rutas API, Server Actions, middleware ni ISR. Las rutas dinámicas usan parámetros de consulta.
- `images.unoptimized: true`.
- Los datos se pedirán desde el navegador en tiempo de ejecución, así que no hará falta volver a
  desplegar para publicar incidencias.
- `not-found.tsx` genera `404.html`, que Pages sirve para las rutas inexistentes.
- Se añade `public/.nojekyll` como precaución por la carpeta `_next`.
