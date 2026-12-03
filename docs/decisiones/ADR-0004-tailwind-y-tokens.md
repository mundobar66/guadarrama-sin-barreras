# ADR-0004 · Tailwind CSS v4 con tokens y contraste verificado

- **Estado:** Aceptada (GSB-002) · **Fecha:** 03/12/2026

## Decisión

- Tailwind CSS v4 con tokens en `@theme` (`src/app/globals.css`) como fuente única de colores.
- Una prueba unitaria lee los tokens del CSS y verifica 24 pares de contraste (4.5:1 para texto y
  3:1 para elementos no textuales).
- Clases de componente propias (`.boton`, `.contenedor`, `.texto-legible`) en `@layer components`.
- `prettier-plugin-tailwindcss` con `tailwindStylesheet` para ordenar las clases de forma estable.

## Consecuencias

Cambiar la paleta por los colores oficiales de VXG solo requiere editar `globals.css`. Las
pruebas avisarán si algún color deja de cumplir el contraste.
