# ADR-0017 · Datos de prueba solo en pruebas e2e, mediante interceptación

- **Estado:** Propuesta (F2, pendiente de revisión) · **Fecha:** 03/12/2026

## Contexto

El mapa necesita datos para probarse, pero no se pueden publicar incidencias ficticias ni usar
un Supabase real (P-12).

## Decisión

- `npm run build:pruebas` compila la web apuntando a `https://datos-prueba.invalid`, un dominio
  reservado que no existe. Playwright intercepta esas peticiones (`tests/e2e/fixtures.ts`) y
  responde con datos sintéticos de `tests/datos-prueba/`, todos marcados como **PRUEBA**.
- Las teselas de OSM también se interceptan (imagen vacía), así que las pruebas no dependen de la red.
- La web publicada se compila con `npm run build` sin variables de datos. Antes de entregar se comprueba que `out/` no contiene `datos-prueba` ni `PRUEBA`.
- Contra la web publicada (`PLAYWRIGHT_BASE_URL`), las pruebas que necesitan datos se omiten y se
  comprueba el estado «sin incidencias».

## Consecuencias

`npm run check` y la CI usan la compilación de pruebas. El despliegue usa la de producción.
