# Sistema de diseño

> **Paleta provisional.** Se basa en la identidad de VXG (azul, verde y blanco), pero **no** son
> los colores oficiales. Se sustituirá cuando VXG facilite los códigos HEX oficiales.

Los tokens están en `src/app/globals.css` (bloque `@theme` de Tailwind v4) y generan clases
como `bg-azul-700`, `text-verde-700` o `border-borde`.

| Token                    | HEX                   | Uso                                                           |
| ------------------------ | --------------------- | ------------------------------------------------------------- |
| `blanco`                 | `#ffffff`             | Fondo principal                                               |
| `tinta`                  | `#1b2430`             | Texto general                                                 |
| `tinta-suave`            | `#4a5565`             | Texto secundario                                              |
| `borde`                  | `#6b7685`             | Bordes de controles (≥ 3:1)                                   |
| `borde-suave`            | `#d5dbe3`             | Separadores decorativos (no se usa como límite de un control) |
| `azul-50` / `azul-100`   | `#eef4fa` / `#d6e6f5` | Fondos suaves                                                 |
| `azul-700`               | `#0b4f8c`             | Enlaces, botón primario, foco                                 |
| `azul-800` / `azul-900`  | `#093f70` / `#0a2e52` | Títulos, pie de página                                        |
| `verde-50` / `verde-100` | `#edf7f0` / `#d3ecdb` | Fondos suaves                                                 |
| `verde-500`              | `#2e8b57`             | **Solo decorativo o no textual** (no apto para texto)         |
| `verde-700`              | `#1e6b3a`             | Lema y texto verde                                            |
| `aviso-*`                | —                     | Aviso de versión en desarrollo                                |
| `foco` / `foco-oscuro`   | `#0b4f8c` / `#ffd34e` | Indicador de foco en fondo claro / en zona oscura             |

**Verificación automática:** `tests/unit/contraste.test.ts` lee los tokens de `globals.css` y
comprueba 24 combinaciones de primer plano y fondo (4.5:1 para texto y 3:1 para elementos no
textuales). Si cambias un color y deja de cumplir, las pruebas fallan.

## Componentes y reglas

- **Foco:** contorno de 3 px con 3 px de separación (`:focus-visible`). En zonas oscuras
  (`.zona-oscura`) el foco pasa a amarillo.
- **Botones** `.boton .boton-primario | .boton-secundario`: altura mínima de 44 px.
- **Enlaces:** siempre subrayados en el texto. En la navegación, la página actual se marca con
  `aria-current="page"`, fondo y subrayado grueso, no solo con color.
- **Navegación:** horizontal a partir de 1024 px (`lg`). Por debajo, un botón «Menú» de divulgación
  con `aria-expanded`/`aria-controls` que se cierra con Escape y devuelve el foco al botón.
- **Tipografía:** fuentes del sistema (sin descargas externas). Tamaño base del 100 % para
  respetar la configuración del usuario.
- **Contenedor de lectura:** `.texto-legible` (máximo 68 caracteres por línea).
- **Movimiento:** se desactiva con `prefers-reduced-motion`. Se tiene en cuenta el modo de alto
  contraste (`forced-colors`).
- **Logotipo:** `LogoReservado` es un recuadro discontinuo con la etiqueta «Espacio reservado para
  el logotipo de Vecinos por Guadarrama». **No se dibuja ningún logotipo.**
