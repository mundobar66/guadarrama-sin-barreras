# ADR-0016 · Paleta derivada del logotipo (valores aproximados)

- **Estado:** Propuesta (F2, pendiente de revisión) · **Fecha:** 03/12/2026

## Contexto

VXG no dispone de códigos de color oficiales. GSB-010 autoriza ajustar la paleta a los colores
del logotipo, con variantes accesibles, y **documentarlos como aproximados**.

## Decisión

| Color del logotipo | Medido en el JPG (aprox.) | Uso permitido                                 |
| ------------------ | ------------------------- | --------------------------------------------- |
| Azul               | `#0187c4` (`azul-500`)    | Gráficos y texto grande (3,99:1 sobre blanco) |
| Verde              | `#7ab323` (`verde-500`)   | **Solo decorativo** (2,53:1)                  |
| Gris del lema      | `#67676b` (`gris-marca`)  | Texto (5,63:1)                                |

- Variantes del mismo tono, ajustando solo la luminosidad:
  - `azul-50` / `azul-100`;
  - `azul-700` `#016593` (enlaces y botones, 6,39:1);
  - `azul-800`;
  - `azul-900` `#04374e`;
  - `verde-600` `#608d1c` (gráficos, ≥ 3:1);
  - `verde-700` `#496b15` (texto, 6,18:1).
- Colores de estado de las incidencias. No proceden del logotipo; se eligieron por contraste con el icono blanco (≥ 4,5:1):
  - rojo `#b3261e`;
  - ámbar `#8a4b00`;
  - azul `#016593`;
  - violeta `#5b3a9e`;
  - verde `#496b15`.
- Todos los pares se comprueban en `tests/unit/contraste.test.ts`. Otra prueba impide usar `verde-500` en los componentes.

## Consecuencias

Si VXG facilita códigos oficiales, se sustituirán los valores `-500` y se recalcularán las variantes (P-06).
