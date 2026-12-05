# Estrategia de pruebas

| Nivel                       | Herramienta                                                                      | Qué cubre                                                                                                                                                                                           | Comando                                     |
| --------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Estático                    | ESLint + `eslint-config-next` + `jsx-a11y` (reglas estrictas)                    | Errores y patrones inaccesibles en JSX                                                                                                                                                              | `npm run lint`                              |
| Tipos                       | TypeScript estricto (`noUncheckedIndexedAccess`)                                 | Coherencia de tipos                                                                                                                                                                                 | `npm run typecheck`                         |
| Formato                     | Prettier + orden de clases Tailwind                                              | Estilo uniforme                                                                                                                                                                                     | `npm run format:check`                      |
| Unitarias                   | Vitest + Testing Library (jsdom)                                                 | Navegación (aria-expanded, Escape, foco, aria-current), espacios reservados, `basePath`, **contraste de tokens**                                                                                    | `npm test`                                  |
| e2e                         | Playwright (Chromium; escritorio 1280 px y móvil Pixel 7)                        | Ruta base, enlace de salto, menú móvil, 404, `lang`, `noindex`, ausencia de desbordamiento a 320/800/1024 px, tamaño de los objetivos ≥ 24 px                                                       | `npm run test:e2e`                          |
| Accesibilidad automática    | axe-core (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`)                | Todas las páginas, la 404 y el menú móvil abierto                                                                                                                                                   | incluido en e2e                             |
| e2e del mapa (F2)           | Playwright con API y teselas **interceptadas** (datos sintéticos PRUEBA)         | Carga, filtros y URL, «Ver en el mapa», ficha, códigos inválidos, error y reintento, sin datos, movimiento reducido, axe con datos                                                                  | `npm run build:pruebas && npm run test:e2e` |
| Auditoría automatizada (F6) | Playwright + axe sobre la compilación de pruebas (`tests/e2e/auditoria.spec.ts`) | Todas las rutas y estados: estructura, teclado completo, reflujo a 320/390 px, texto al 200 %, espaciado 1.4.12, objetivos 2.5.8, movimiento reducido. Detalle en `docs/auditoria-accesibilidad.md` | `npm run build:pruebas && npm run test:e2e` |
| Base de datos (F1)          | Vitest + `pg` sobre PostgreSQL (15 y 17 en CI) con simulación de Supabase        | RLS, roles, MFA, escalada, revocación, contactos, cuarentena, estados, historial, códigos, coordenadas, reproducibilidad y concurrencia                                                             | `npm run test:db`                           |

Las pruebas e2e se ejecutan contra la **exportación estática real** (`out/`), servida por
`scripts/serve-static.mjs` bajo `/guadarrama-sin-barreras/`, como en GitHub Pages.

## Límites

Las pruebas automáticas detectan **solo una parte** de los problemas de accesibilidad. Antes del
lanzamiento hace falta una auditoría manual (F6): teclado completo, NVDA + Firefox, VoiceOver
(macOS e iOS), TalkBack, zoom al 200 % y 400 %, espaciado de texto (1.4.12), modo de alto
contraste y pruebas con usuarios reales.

## Pruebas de base de datos (F1)

- Requieren un PostgreSQL **local** (`DATABASE_URL`; por defecto
  `postgres://postgres:postgres@127.0.0.1:5432/postgres`). El script se niega a usar hosts remotos.
- `tests/db/preparacion-global.ts` crea desde cero la base `gsb_pruebas`: aplica
  `supabase/pruebas/entorno-supabase.sql` y después las migraciones.
- Cada prueba se ejecuta en una transacción que se deshace. Los datos sintéticos están marcados
  como **PRUEBA** y usan `@ejemplo.invalid`; nunca salen de las bases de prueba.
- Las pruebas de reproducibilidad y concurrencia crean bases temporales y las eliminan al terminar.
- `npm run check` **no** incluye `test:db` (necesita PostgreSQL); en CI se ejecuta en el trabajo
  `base-de-datos`.

## Pruebas del mapa (F2)

- `npm run build:pruebas` compila contra `https://datos-prueba.invalid`. `tests/e2e/fixtures.ts`
  intercepta la API y las teselas de OSM. Los datos están en `tests/datos-prueba/` y no se publican
  (ADR-0017).
- `npm run check` ya usa la compilación de pruebas. La web publicada se compila con `npm run build`.
- Contra la web publicada (`PLAYWRIGHT_BASE_URL`), las pruebas con datos se omiten y se comprueba
  el mapa vacío con su aviso.
