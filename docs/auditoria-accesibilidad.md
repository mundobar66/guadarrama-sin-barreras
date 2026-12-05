# Auditoría de accesibilidad (F6, GSB-083 y GSB-089)

> **Esto no es una declaración de conformidad.** El objetivo del proyecto es WCAG 2.2 nivel AA,
> pero **no se afirma que se cumpla** hasta completar la auditoría manual de este documento
> (lectores de pantalla, pruebas con personas usuarias y revisión criterio a criterio). Las
> herramientas automáticas detectan solo una parte de los problemas.

## 1. Qué se ha verificado automáticamente

Entorno: exportación estática de pruebas (`npm run build:pruebas`), API y teselas **simuladas**
con datos sintéticos marcados como PRUEBA (ADR-0017). Navegador: Chromium de Playwright 1.63.0,
proyectos `escritorio` (Desktop Chrome, 1280×720) y `movil` (Pixel 7, 412×915). No se ha
probado en Firefox ni en Safari.

### 1.1 Rutas y estados recorridos (`tests/e2e/auditoria.spec.ts`)

| Estado                                                  | Ruta                              |
| ------------------------------------------------------- | --------------------------------- |
| Portada con mapa y listado (30 de PRUEBA)               | `/`                               |
| Portada filtrada con resultados (6 de 30)               | `/?estado=solucionada`            |
| Ficha de incidencia                                     | `/incidencia/?id=GSB-2026-000007` |
| Ficha inexistente                                       | `/incidencia/?id=GSB-2026-999999` |
| Comunicar: formulario vacío                             | `/comunicar/`                     |
| Comunicar: con el resumen de errores                    | `/comunicar/`                     |
| Comunicar: recibo con código de seguimiento             | `/comunicar/`                     |
| Gestión: acceso (sin sesión)                            | `/gestion/`                       |
| Gestión: verificación en dos pasos (aal1)               | `/gestion/`                       |
| Gestión: cuenta sin rol                                 | `/gestion/`                       |
| Gestión: bandeja de moderación (aal2)                   | `/gestion/`                       |
| Gestión: activar sin enlace                             | `/gestion/activar/`               |
| El proyecto, Cómo participar, Accesibilidad, Privacidad | sus rutas                         |
| Página 404                                              | `/no-existe/`                     |

### 1.2 Comprobaciones por estado

| Comprobación                                                                                                                                                                                                                                                                                                                    | Criterios                                 | Proyectos                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------- |
| axe-core con etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`: 0 infracciones                                                                                                                                                                                                                                   | varios (ver tabla 2)                      | escritorio y móvil           |
| Un solo `h1`; `banner`, `main`, `contentinfo` y `navigation` «Principal» únicos; `lang="es"`; título                                                                                                                                                                                                                            | 1.3.1, 2.4.2, 3.1.1                       | escritorio y móvil           |
| Sin `tabindex` positivo                                                                                                                                                                                                                                                                                                         | 2.4.3                                     | escritorio y móvil           |
| Recorrido completo con Tab: el primer Tab llega a «Saltar al contenido principal»; cada elemento enfocado está en pantalla, tiene indicador (contorno ≥ 2 px o sombra), no está tapado por otro elemento y sigue el orden del documento; el foco sale de la página (sin trampas) y Mayús+Tab también recorre hasta el principio | 2.1.1, 2.1.2, 2.4.1, 2.4.3, 2.4.7, 2.4.11 | escritorio y móvil           |
| Sin desplazamiento horizontal ni texto recortado a **320 px** y a **390 px**                                                                                                                                                                                                                                                    | 1.4.10                                    | escritorio (viewport fijado) |
| Texto al **200 %** (`font-size` raíz) a 1280 px: sin desplazamiento horizontal ni recortes                                                                                                                                                                                                                                      | 1.4.4                                     | escritorio                   |
| Espaciado de texto (interlineado 1,5; letras 0,12 em; palabras 0,16 em; párrafos 2 em) a 390 px                                                                                                                                                                                                                                 | 1.4.12                                    | escritorio                   |
| Objetivos de puntero ≥ 24×24 px o con la excepción de espaciado (círculo de 24 px sin solaparse) y la excepción «en línea»                                                                                                                                                                                                      | 2.5.8                                     | escritorio y móvil           |
| Mapa, filtros y listado **con resultados** a 390 px: filtro por teclado, «Ver en el mapa» abre la ventana, la ventana cabe en pantalla, **Escape la cierra y devuelve el foco al marcador** (también con el foco dentro de la ventana)                                                                                          | 1.4.10, 2.1.1, 2.4.3                      | escritorio y móvil           |
| `prefers-reduced-motion: reduce`: sin animaciones ni transiciones > 0,01 s en la portada y en el selector de ubicación; Leaflet sin `fade-anim`                                                                                                                                                                                 | 2.3.3 (AAA, buena práctica)               | escritorio y móvil           |

Ya cubierto antes de F6 (sin duplicar): axe en todas las páginas, menú móvil y 404
(`accesibilidad.spec.ts`); enlace de salto, menú móvil con Escape, reflujo a 320/800/1024 px de la
cabecera (`navegacion.spec.ts`); mapa con teclado, nombres de marcadores y grupos, controles en
español, movimiento reducido en el mapa (`mapa.spec.ts`); resumen de errores enlazado y foco en el
recibo (`comunicar.spec.ts`); activación, TOTP, confirmación de publicación, rechazo y retirada con
axe (`gestion.spec.ts`); contraste de todos los pares de tokens (`tests/unit/contraste.test.ts`).

### 1.3 Resultados

Ejecución de `npm run check` del 05/12/2026 (resultados exactos en el informe GSB-083 de la
rama): ESLint, TypeScript, Prettier, Vitest y Playwright en verde. Batería e2e completa:
**241 superadas, 39 omitidas, 0 fallidas** (280 en total; las 39 omitidas son 5 previas que solo se ejecutan contra la web publicada o en otro proyecto, y 34 de reflujo y espaciado que fijan su propio viewport y solo se ejecutan en `escritorio`). Vitest: **169 de 169** (13 archivos). Solo la nueva auditoría: **137 superadas, 34 omitidas, 0 fallidas** (`GSB_E2E_PORT=4402`, servidor propio de esta copia de trabajo).

### 1.4 Defectos encontrados y corregidos

1. **Cabecera con texto ampliado (1.4.4/1.4.10).** A partir de 1280 px de ancho, con el texto
   al 200 %, la navegación de escritorio no podía encoger ni pasar a varias líneas y desbordaba
   827 px hacia la derecha. Corregido en `Cabecera.tsx` (`xl:min-w-0 xl:shrink`) y
   `NavegacionPrincipal.tsx` (`xl:flex-wrap xl:justify-end`). Prueba: «texto al 200 %…».
   Nota: con el zoom del navegador las consultas de medios en `rem` cambian y aparece el menú
   móvil; el fallo se manifestaba con ampliaciones solo de texto que no cambian el punto de
   corte.
2. **Ventana del mapa y Escape (2.1.1/2.4.3).** Leaflet solo cierra la ventana con Escape si el
   foco está en el contenedor del mapa. Tras «Ver en el mapa» el foco queda en el marcador, y
   Escape no hacía nada; si el foco estaba dentro de la ventana y se cerraba, el foco se perdía.
   Corregido en `MapaIncidencias.tsx`: Escape cierra la ventana y devuelve el foco al marcador.
   Prueba: «mapa, filtros y listado con resultados a 390 px».

### 1.5 Observaciones que no son fallos automáticos (para la revisión manual)

- Los enlaces de título del listado, «Volver al mapa» y los enlaces del resumen de errores miden
  unos 20–21 px de alto: cumplen 2.5.8 por la **excepción de espaciado**, pero están por debajo
  de los 44 px recomendados para personas con poca precisión de movimiento.
- Los botones de zoom de Leaflet miden 30×30 px (cumplen 24 px; por debajo de 44 px).
- El mapa de la portada añade un elemento enfocable por marcador o grupo (hasta 30 con los datos
  de prueba). Valorar en la auditoría manual si el número de tabulaciones es razonable; el
  listado equivalente y el enlace de salto lo mitigan.
- La simulación del texto al 200 % cambia el `font-size` raíz; no reproduce exactamente el ajuste
  de «Tamaño de texto» de Chrome para Android ni el texto dinámico de iOS.

## 2. Lista de comprobación WCAG 2.2 AA (criterio a criterio)

Leyenda: **Auto** = verificado automáticamente en lo que una herramienta puede medir (no exime
de la revisión manual); **Manual** = pendiente de auditoría manual; **N/A** = no aplica con el
contenido actual (revisar si cambia).

### Perceptible

| Criterio                                         | Estado        | Qué revisar a mano                                                                                                                |
| ------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1.1.1 Contenido no textual (A)                   | Auto + Manual | Calidad del texto alternativo de las fotos aprobadas (lo escribe moderación); logotipo; iconos de estado con texto; vista previa. |
| 1.2.1–1.2.5 Multimedia (A/AA)                    | N/A           | No hay audio ni vídeo.                                                                                                            |
| 1.3.1 Información y relaciones (A)               | Auto + Manual | Grupos de campos (`fieldset`/`legend`), listas de definición del listado, tablas si las hubiera, jerarquía de encabezados.        |
| 1.3.2 Secuencia significativa (A)                | Manual        | Orden de lectura con lector de pantalla en portada (filtros → mapa → listado) y en la ficha.                                      |
| 1.3.3 Características sensoriales (A)            | Manual        | Que ninguna instrucción dependa de forma, posición o color («la cruz», «el botón azul»).                                          |
| 1.3.4 Orientación (AA)                           | Manual        | Girar el teléfono: el contenido funciona en vertical y horizontal.                                                                |
| 1.3.5 Propósito de los campos (AA)               | Auto + Manual | `autocomplete` en nombre, correo y contraseñas; comprobar en el panel.                                                            |
| 1.4.1 Uso del color (A)                          | Manual        | Estados de incidencia con icono y texto; errores con icono y texto; enlaces subrayados.                                           |
| 1.4.2 Control del audio (A)                      | N/A           | No hay audio.                                                                                                                     |
| 1.4.3 Contraste mínimo (AA)                      | Auto + Manual | Tokens verificados por prueba unitaria; revisar texto sobre teselas del mapa, ventanas de Leaflet y atribución.                   |
| 1.4.4 Cambio de tamaño del texto (AA)            | Auto + Manual | Zoom real del navegador al 200 % en Chrome, Firefox y Safari; «Tamaño de texto» de Android.                                       |
| 1.4.5 Imágenes de texto (AA)                     | Manual        | El logotipo es la única imagen con texto (excepción de logotipo).                                                                 |
| 1.4.10 Reflujo (AA)                              | Auto + Manual | Zoom al 400 % a 1280 px en escritorio; el mapa es contenido bidimensional (exento), pero sus controles deben seguir accesibles.   |
| 1.4.11 Contraste sin texto (AA)                  | Manual        | Bordes de campos, casillas, marcadores, cruz del selector, indicador de foco sobre el mapa.                                       |
| 1.4.12 Espaciado del texto (AA)                  | Auto + Manual | Repetir con un marcador de espaciado en Firefox; revisar botones y ventanas del mapa.                                             |
| 1.4.13 Contenido al pasar el puntero o foco (AA) | Manual        | `title` de Leaflet en los marcadores; ventanas del mapa (se abren al activar, no al pasar).                                       |

### Operable

| Criterio                                | Estado        | Qué revisar a mano                                                                                                                                                                                            |
| --------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1.1 Teclado (A)                       | Auto + Manual | Completar con teclado: comunicar (incluida la ubicación sin ratón), filtros, mapa (flechas, + y −), panel de moderación completo.                                                                             |
| 2.1.2 Sin trampas para el foco (A)      | Auto + Manual | Mapa, ventanas de Leaflet, menú móvil, recuadros de confirmación del panel.                                                                                                                                   |
| 2.1.4 Atajos de teclado (A)             | Manual        | Leaflet usa flechas, + y − solo con el foco en el mapa (no son atajos de un carácter globales). Confirmar.                                                                                                    |
| 2.2.1 Tiempo ajustable (A)              | Manual        | Caducidad de la sesión del panel y del código TOTP (30 s, impuesto por el estándar); que no se pierdan datos del formulario.                                                                                  |
| 2.2.2 Pausar, detener, ocultar (A)      | N/A           | No hay contenido en movimiento automático.                                                                                                                                                                    |
| 2.3.1 Tres destellos (A)                | N/A           | Sin destellos.                                                                                                                                                                                                |
| 2.4.1 Evitar bloques (A)                | Auto          | Enlace de salto (verificado en todas las rutas y estados).                                                                                                                                                    |
| 2.4.2 Titulado de páginas (A)           | Auto + Manual | Que el título sea descriptivo en cada estado del panel.                                                                                                                                                       |
| 2.4.3 Orden del foco (A)                | Auto + Manual | Movimientos de foco programados: resumen de errores, recibo, encabezados del panel, recuadros de confirmación.                                                                                                |
| 2.4.4 Propósito de los enlaces (A)      | Manual        | Enlaces «Ver la ficha completa» repetidos en ventanas del mapa (el contexto los distingue).                                                                                                                   |
| 2.4.5 Múltiples vías (AA)               | Manual        | Navegación principal + listado + mapa. Confirmar para la ficha de incidencia.                                                                                                                                 |
| 2.4.6 Encabezados y etiquetas (AA)      | Manual        | Claridad de etiquetas y encabezados.                                                                                                                                                                          |
| 2.4.7 Foco visible (AA)                 | Auto + Manual | Comprobar a simple vista sobre el mapa, en el menú móvil y en modo de alto contraste de Windows.                                                                                                              |
| 2.4.11 Foco no oculto (mínimo) (AA)     | Auto + Manual | Ventanas de Leaflet y controles de zoom sobre marcadores enfocados.                                                                                                                                           |
| 2.5.1 Gestos con el puntero (A)         | Manual        | El mapa admite pellizcar, pero todo tiene alternativa de un solo puntero (botones + y −).                                                                                                                     |
| 2.5.2 Cancelación del puntero (A)       | Manual        | Botones nativos (se activan al soltar).                                                                                                                                                                       |
| 2.5.3 Etiqueta en el nombre (A)         | Manual        | Nombres accesibles que contienen el texto visible (p. ej. «Quitar la fotografía 1», «Ver en el mapa la incidencia …»).                                                                                        |
| 2.5.4 Activación por movimiento (A)     | N/A           | No se usa.                                                                                                                                                                                                    |
| 2.5.7 Movimientos de arrastre (AA)      | Manual        | **Selector de ubicación sin arrastrar**: «Usar mi ubicación actual», flechas del teclado + «Usar el centro del mapa», botones de zoom y referencia textual. Probarlo con el dedo sin arrastrar y con teclado. |
| 2.5.8 Tamaño del objetivo (mínimo) (AA) | Auto          | Verificado con excepciones de espaciado y en línea; ver 1.5.                                                                                                                                                  |

### Comprensible

| Criterio                                    | Estado        | Qué revisar a mano                                                                                             |
| ------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------- |
| 3.1.1 Idioma de la página (A)               | Auto          | `lang="es"` en todas las rutas.                                                                                |
| 3.1.2 Idioma de las partes (AA)             | Manual        | Términos en otro idioma (p. ej. «OpenStreetMap», «Leaflet»: nombres propios).                                  |
| 3.2.1 Al recibir el foco (A)                | Manual        | Ningún cambio de contexto al enfocar.                                                                          |
| 3.2.2 Al introducir datos (A)               | Manual        | Los filtros actualizan listado y URL al cambiar (no cambian de página); anunciado por el recuento.             |
| 3.2.3 Navegación coherente (AA)             | Manual        | Cabecera y pie iguales en todas las páginas.                                                                   |
| 3.2.4 Identificación coherente (AA)         | Manual        | Mismos nombres para las mismas funciones.                                                                      |
| 3.2.6 Ayuda coherente (A)                   | Manual        | Si se ofrece contacto o ayuda, en el mismo lugar en todas las páginas.                                         |
| 3.3.1 Identificación de errores (A)         | Auto + Manual | Resumen enlazado y `aria-invalid` (verificado); revisar los mensajes del panel y de activación.                |
| 3.3.2 Etiquetas o instrucciones (A)         | Manual        | Formulario y panel.                                                                                            |
| 3.3.3 Sugerencias ante errores (AA)         | Manual        | Que cada mensaje diga cómo corregir el error.                                                                  |
| 3.3.4 Prevención de errores (AA)            | Manual        | Publicar y retirar exigen escribir el código (P-30); comunicar: valorar un paso de revisión antes de enviar.   |
| 3.3.7 Entrada redundante (A)                | Manual        | No se piden los mismos datos dos veces en el mismo proceso.                                                    |
| 3.3.8 Autenticación accesible (mínimo) (AA) | Manual        | Panel: contraseña (se permite pegar y gestores de contraseñas) y TOTP (se permite pegar el código). Comprobar. |

### Robusto

| Criterio                         | Estado        | Qué revisar a mano                                                                                                                                                                                                                                |
| -------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1.2 Nombre, función, valor (A) | Auto + Manual | Controles de Leaflet (`role="button"` añadido), marcadores con `aria-label`, menú con `aria-expanded`, casillas y desplegables.                                                                                                                   |
| 4.1.3 Mensajes de estado (AA)    | Manual        | **Comprobar con lector de pantalla** que se anuncian: recuento del listado al filtrar, «Ubicación elegida…», «Se ha añadido 1 fotografía», «Enviando la incidencia…», «Código copiado.», avisos del panel («Incidencia … publicada en el mapa.»). |

## 3. Auditoría manual pendiente (guion)

Realizarla sobre la **compilación de pruebas** o un entorno que no sea producción. Si se hace en
producción, solo lectura: **no enviar incidencias reales ni publicar nada**.

1. **Teclado (escritorio, Chrome y Firefox):** recorrer todas las rutas de 1.1; comunicar una
   incidencia de PRUEBA eligiendo la ubicación solo con flechas y «Usar el centro del mapa».
2. **NVDA + Firefox (Windows):** encabezados (H), puntos de referencia (D), formularios (F);
   anuncio de errores, mensajes de estado (4.1.3) y movimientos de foco; listado como
   alternativa al mapa (debe contener toda la información de los marcadores).
3. **TalkBack + Chrome (Android):** mismo recorrido con gestos; el mapa se puede omitir y todo se
   consigue con el listado; selector de ubicación con «Usar mi ubicación actual».
4. **VoiceOver + Safari (iOS y macOS):** rotor de encabezados y puntos de referencia; formulario;
   recibo con el código de seguimiento (que se lea y se pueda copiar).
5. **Zoom:** 200 % y 400 % del navegador; «Tamaño de texto» de Android al máximo; texto dinámico
   de iOS.
6. **Espaciado de texto** con un marcador (bookmarklet) en Firefox.
7. **Alto contraste:** Windows (colores forzados) y modo oscuro del sistema (la web no tiene tema
   oscuro: comprobar que no se rompe).
8. **Movimiento reducido** activado en el sistema.
9. **Pruebas con personas usuarias** de los perfiles destinatarios (discapacidad visual,
   motora, cognitiva, personas mayores y familias con carritos).

Registrar cada hallazgo con: ruta, estado, criterio, tecnología de apoyo, pasos y gravedad.
