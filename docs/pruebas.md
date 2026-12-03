# Estrategia de pruebas

| Nivel                    | Herramienta                                                       | Qué cubre                                                                                                                                     | Comando                |
| ------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Estático                 | ESLint + `eslint-config-next` + `jsx-a11y` (reglas estrictas)     | Errores y patrones inaccesibles en JSX                                                                                                        | `npm run lint`         |
| Tipos                    | TypeScript estricto (`noUncheckedIndexedAccess`)                  | Coherencia de tipos                                                                                                                           | `npm run typecheck`    |
| Formato                  | Prettier + orden de clases Tailwind                               | Estilo uniforme                                                                                                                               | `npm run format:check` |
| Unitarias                | Vitest + Testing Library (jsdom)                                  | Navegación (aria-expanded, Escape, foco, aria-current), espacios reservados, `basePath`, **contraste de tokens**                              | `npm test`             |
| e2e                      | Playwright (Chromium; escritorio 1280 px y móvil Pixel 7)         | Ruta base, enlace de salto, menú móvil, 404, `lang`, `noindex`, ausencia de desbordamiento a 320/800/1024 px, tamaño de los objetivos ≥ 24 px | `npm run test:e2e`     |
| Accesibilidad automática | axe-core (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) | Todas las páginas, la 404 y el menú móvil abierto                                                                                             | incluido en e2e        |

Las pruebas e2e se ejecutan contra la **exportación estática real** (`out/`), servida por
`scripts/serve-static.mjs` bajo `/guadarrama-sin-barreras/`, como en GitHub Pages.

## Límites

Las pruebas automáticas detectan **solo una parte** de los problemas de accesibilidad. Antes del
lanzamiento hace falta una auditoría manual (F6): teclado completo, NVDA + Firefox, VoiceOver
(macOS e iOS), TalkBack, zoom al 200 % y 400 %, espaciado de texto (1.4.12), modo de alto
contraste y pruebas con usuarios reales.
