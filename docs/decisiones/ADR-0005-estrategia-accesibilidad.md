# ADR-0005 · Estrategia de accesibilidad y pruebas

- **Estado:** Aceptada · **Fecha:** 03/12/2026

## Decisión

- Objetivo WCAG 2.2 AA, **sin declarar conformidad** hasta la auditoría manual (F6).
- Capas: reglas estrictas de `jsx-a11y` en el lint, pruebas unitarias de comportamiento ARIA,
  axe-core en e2e (escritorio y móvil, incluido el menú abierto y la 404), y pruebas e2e de
  desbordamiento (320, 800 y 1024 px) y de tamaño de los objetivos (≥ 24 px).
- La navegación horizontal empieza en 1024 px. A 800 px se desbordaba, y la prueba de
  desbordamiento en 800 px lo vigila.
- Foco visible propio de 3 px, enlace de salto, `main` enfocable, `lang="es"` y zoom sin restringir.

## Consecuencias

Las pruebas automáticas no garantizan el cumplimiento. La auditoría manual sigue siendo obligatoria.
