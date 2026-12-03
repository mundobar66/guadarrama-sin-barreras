# Sistema de diseño

> **Paleta derivada del logotipo oficial de VXG (GSB-010).** Los colores «-500» son valores
> **aproximados** medidos sobre el JPG; **no son códigos corporativos oficiales** (ver ADR-0016).

Los tokens están en `src/app/globals.css` (bloque `@theme` de Tailwind v4) y generan clases
como `bg-azul-700`, `text-verde-700` o `border-borde`.

| Token                         | HEX                   | Uso                                                                        |
| ----------------------------- | --------------------- | -------------------------------------------------------------------------- |
| `blanco`                      | `#ffffff`             | Fondo principal                                                            |
| `tinta`                       | `#1b2430`             | Texto general                                                              |
| `tinta-suave`                 | `#5c5c61`             | Texto secundario                                                           |
| `gris-marca`                  | `#67676b`             | Gris del lema del logotipo (aprox.)                                        |
| `borde` / `borde-suave`       | `#6b7685` / `#d5dbe3` | Bordes de controles (≥ 3:1) / separadores decorativos                      |
| `azul-50` / `azul-100`        | `#ebf9ff` / `#ccefff` | Fondos suaves                                                              |
| `azul-500`                    | `#0187c4`             | **Azul del logotipo (aprox.)**: gráficos y texto grande, no texto normal   |
| `azul-700`                    | `#016593`             | Enlaces, botón primario, foco                                              |
| `azul-800` / `azul-900`       | `#014d70` / `#04374e` | Títulos, pie de página                                                     |
| `verde-50` / `verde-100`      | `#f4fbea` / `#e5f5cc` | Fondos suaves                                                              |
| `verde-500`                   | `#7ab323`             | **Verde del logotipo (aprox.)**: solo decorativo; prohibido en componentes |
| `verde-600`                   | `#608d1c`             | Gráficos verdes con significado (≥ 3:1)                                    |
| `verde-700`                   | `#496b15`             | Lema y texto verde                                                         |
| `estado-*`                    | ver ADR-0016          | Estados de incidencia (siempre con icono y texto)                          |
| `error-texto` / `error-fondo` | `#8c1d18` / `#fdecea` | Mensajes de error                                                          |
| `aviso-*`                     | —                     | Aviso de versión en desarrollo                                             |
| `foco` / `foco-oscuro`        | `#016593` / `#ffd34e` | Indicador de foco en fondo claro / en zona oscura y marcadores             |

**Verificación automática:** `tests/unit/contraste.test.ts` lee los tokens de `globals.css` y
comprueba 41 combinaciones de primer plano y fondo (4.5:1 para texto y 3:1 para elementos no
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
- **Logotipo:** `LogoVXG` muestra el archivo oficial **sin modificar su diseño** (ADR-0006). No
  se redibuja, no se recolorea y no se vectoriza. En fondos oscuros va sobre una placa blanca.
- **Mapa y estados:** cada estado tiene color, pictograma y nombre (`IconoEstado`,
  `EtiquetaEstado`). Los marcadores tienen un borde blanco y un contorno oscuro para destacar
  sobre cualquier fondo del mapa. La leyenda explica estados y grupos.
- **Filtros:** `<select>` con `<label>` visible y altura de 44 px. Cambiar un filtro no cambia de
  contexto; el recuento se anuncia con `role="status"`.
