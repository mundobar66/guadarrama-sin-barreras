# CLAUDE.md — Instrucciones permanentes del proyecto

**Guadarrama sin barreras** · _Detectar · Documentar · Solucionar_
Plataforma ciudadana de accesibilidad de Guadarrama. Promotor: **Vecinos por Guadarrama (VXG)**.

## Gobernanza (obligatorio)

- La **dirección técnica y la supervisión** las ejerce ChatGPT a través del usuario. Cada fase
  necesita **autorización expresa** (documentos `GSB-NNN`). No empieces una fase sin ella.
- Estado actual: **F0 cerrada (GSB-008)**. **F1 cerrada (GSB-010)** en implementación y pruebas
  locales, con la validación sobre Supabase real pendiente. **F2 «Mapa público» autorizada (GSB-010)**,
  implementada y pendiente de revisión (GSB-011). **F3 «Comunicar» autorizada con carácter urgente
  (GSB-012-URG)** y proyecto real de Supabase autorizado y creado (GSB-016, ref `gfijpxokvfbekuqxyjgm`);
  lanzamiento fusionado y publicado (PR #5, GSB-062). **GSB-065**: activación de la cuenta del equipo
  y recuperación de la contraseña (`/gestion/activar/`), fusionada y publicada (PR #6). **GSB-068**:
  acceso de administración con TOTP operativo en producción (05/12/2026). **GSB-073**: confirmación
  antes de publicar (P-30), corrección de P-34 y retirada auditada de publicaciones (ADR-0020), fusionada y
  publicada (PR #8, GSB-075); la migración `20261205100000` está **aplicada en producción** (SQL 07 v3, GSB-094;
  no volver a ejecutar 07). **P-36 cerrada (GSB-103)**: borrado real de fotos verificado en producción con
  GSB-2026-000004, rechazada y nunca publicada. **Puesta en servicio (GSB-106)**: web pública v1.0.0 (`sitio.enDesarrollo = false`); recepción de
  incidencias cerrada hasta que VXG confirmó las bases jurídicas (P-42; abierta en GSB-118); sección «Equipo» retirada hasta P-40;
  copias cifradas preparadas (P-41). **Dominio institucional definitivo y activo (GSB-115):**
  `https://barreras.vecinosporguadarrama.es` (`GSB_BASE_PATH=/`; las direcciones de github.io redirigen; ver
  `docs/dominio-propio.md`). Apertura de la recepción preparada (GSB-116): ponderación en
  `docs/ponderacion-interes-legitimo.md` y bases propuestas en `src/config/legal.ts`, **sin abrir**. **GSB-118**: cierre
  también en el servidor (`enviar-incidencia` exige el secreto `GSB_RECEPCION=abierta`; cerrada por
  defecto), compromiso del equipo y ficha del RAT; **recepción ABIERTA** con la PR de
  apertura (bases en `src/config/legal.ts`). **GSB-124**: copias P-41 endurecidas con el rol `gsb_copias`; P-44/P-45
  resueltos en el código (migración `20261207100000` y función `purgar-archivos`, **sin activar**; ver
  `docs/conservacion-y-purgas.md`); apertura y cierre de emergencia en `docs/procedimiento-apertura-cierre.md`
  (para cerrar, borrar el secreto `GSB_RECEPCION` en Supabase). **GSB-131**: SQL manual 10/11/12 para
  aplicar `20261207100000` (aplicación única; `docs/procedimiento-sql-10.md`); copias **suspendidas** (claves S3 globales y
  datos en claro en GitHub Actions). **GSB-139**: PR #21 y #22 fusionadas; cifrado en origen (propuesta D: migración
  `20261208100000`, función `exportar-fotos`, ADR-0022) desarrollado y **sin activar**. **GSB-148**: inspector de copias corregido (no acredita cifrado:
  solo `restaurar` lo hace); SQL manual 13/14/15 de `20261208100000` (`generar-13.mjs`,
  `docs/procedimiento-sql-13.md`) y 16 (consistencia de fotos). **GSB-164**: SQL 10 (28/28) y SQL 13 (23/23)
  **aplicados en producción** por la segunda sesión (MCP de Supabase); **no repetir**; copias y purgas sin activar.
  **GSB-168**: esta sesión solo desarrollo, GitHub, documentación y despliegue; Supabase lo opera la segunda sesión. **GSB-178**: PR #19
  fusionada y recepción abierta en producción. **GSB-182**: buscador de calles con callejero oficial **estático**
  (CartoCiudad, `public/datos/callejero.json`, ADR-0023) y selección táctil en el mapa; **PR #24 fusionada y publicada (GSB-184/185)**. **GSB-196**: limpieza de producción hecha por la
  segunda sesión (seis incidencias y siete fotos de prueba eliminadas; auditoría con 30 registros, conservados los 17 anteriores;
  contador de incidencias en 6; recepción abierta y web publicada). **GSB-197**: pendientes priorizados en `docs/pendientes.md`
  (imprescindibles y mejoras posteriores); guía de moderación al día. **GSB-199/204**: PR #26 fusionada en `7038196`.
  **GSB-212 (Work, 09/12/2026)**: P-40 aplicado una sola vez (SQL 17: 6 OK; SQL 18: APLICADA);
  no repetir SQL 17. P-27 corregido, `enviar-incidencia` versión 7 con el código de main y
  `GSB_IP_CLIENTE=cf-connecting-ip`; recepción abierta. `exportar-fotos` ya estaba desplegada y
  fue cotejada, no se redespliega. «Equipo» sigue condicionado por `GSB_EQUIPO`; no se ha habilitado.
  `gsb_copias` NOLOGIN y sin lectura de tablas; sin clave pública ni secreto de exportación;
  copias automáticas y purgas generales sin activar. SMTP propio desactivado; una administración con TOTP.
  **GSB-215/216 (10/12/2026)**: preparación y correcciones en rama de revisión; no cambia producción.
  SQL 11/14 y reversión 12/15 antiguos dependían de incidencias borradas por GSB-196: no usarlos.
  Los generadores corregidos usan compatibilidad estructural, independiente de los datos, y exigen
  identificar el proyecto externamente en el panel o la conexión; no identifican un clon exacto.
  No ejecutar SQL 10/13 de nuevo ni ninguna reversión sin autorización específica sobre el archivo revisado.
  Restauración solo en un destino local nuevo; ver `docs/restauracion-operativa.md`.
  Activaciones pendientes, intervenciones desde Android y bloqueos: `docs/activaciones-pendientes.md`.
  **GSB-219 (12/12/2026)**: Claude asume también la operación técnica de Supabase (Work deja de intervenir).
  SMTP propio (`barreras@vecinosporguadarrama.es`, SiteGround, 465) configurado por la persona usuaria; plantillas
  en español en `supabase/plantillas-correo/`. Recuperación de incidencias por correo (ADR-0025, migración
  `20261212100000`, función `recuperar-incidencias`) **desactivada** salvo `GSB_RECUPERACION=activada` (secreto y
  variable); ver `docs/recuperacion-por-correo.md`. Web simplificada con ayudas «?» (`src/components/Ayuda.tsx`).
  **GSB-223**: Turnstile preparado y apagado (ADR-0026, `docs/turnstile.md`; variable `GSB_TURNSTILE_SITIO` y secreto
  `GSB_TURNSTILE_SECRETO`); Firefox y WebKit en el CI; protocolo de lectores en `docs/pruebas-lectores-pantalla.md`;
  diagnóstico SMTP para Claude Supabase (`supabase/functions/diagnostico-smtp`, temporal). Los ajustes de Supabase los
  hace **Claude Supabase**; esta sesión no los toca.
  **VXG-GSB-001 (GSB-137, 06/12/2026)**: VXG aprobó
  internamente bases, buzón, compromiso, uso no político, RAT y plazos (sin activar purgas); no es validación jurídica
  externa; ver `docs/acuerdos-vxg/`. Firmas pendientes. Estado y restricciones en `docs/requisitos-lanzamiento.md`. Los SQL 07/08/09 se generan con `scripts/sql-manual/generar-07.mjs` y los 10/11/12, con `generar-10.mjs`. Las referencias a incidencias técnicas
  `GSB-2026-000001` a `000004` son históricas: GSB-196 eliminó los datos de prueba.
  La recepción está abierta; no recrear esas incidencias para superar una guarda SQL. No crear otros proyectos de Supabase. Consulta `docs/hoja-de-ruta.md` y `docs/pendientes.md`
  antes de empezar cualquier trabajo.
- Entrega **informes, resultados, preguntas y solicitudes de autorización en un único bloque de
  código Markdown** (con valla de cuatro acentos graves si contiene bloques de código), listo
  para copiarlo íntegro.
- Los informes se numeran de forma correlativa: `GSB-003`, `GSB-004`, etc.
- **No inventes resultados de pruebas.** Distingue "verificado" de "no verificado".
- Trabaja en la rama de desarrollo asignada. **No fusiones con `main`** sin autorización.
  Prepara una solicitud de incorporación de cambios (PR) para revisión.
- No contrates servicios, no introduzcas credenciales reales, no publiques datos personales y no
  modifiques otros repositorios.

## Comunicación (instrucciones permanentes del usuario)

1. Usa **siempre el español** en todas las comunicaciones: descripción de las operaciones,
   mensajes de progreso, explicaciones técnicas, decisiones, errores, advertencias y resultados
   de pruebas (incluidas las descripciones de los comandos que se ejecutan).
2. El usuario quiere **observar y entender en tiempo real** lo que se está haciendo: anuncia
   brevemente cada operación antes de ejecutarla e informa de su resultado.
3. Mantén en inglés **solo** los comandos, nombres técnicos y elementos de código que lo requieran.
4. Entrega siempre los informes, resultados, preguntas y solicitudes de autorización en **un único
   bloque de código Markdown** con botón de copiar, cuando la interfaz lo permita.
5. Si hace falta intervención humana, da instrucciones pensadas **preferentemente para un teléfono
   Android** (navegador Chrome; si la app de GitHub no ofrece la opción, indicar «Versión para
   ordenador»).

## Reglas de contenido y producto

- **No inventes ni modifiques el logotipo de VXG.** El archivo oficial está en
  `public/marca/logo-vxg-original.jpg` (GSB-010) y se muestra con `src/components/LogoVXG.tsx`.
  Solo se permiten reducciones de tamaño; nada de recortes, recoloreados ni redibujos.
- Los colores de la paleta derivados del logotipo son **aproximados**, no oficiales (ADR-0016).
  `verde-500` es solo decorativo.
- **No asumas la forma jurídica de VXG ni inventes datos legales** (NIF, domicilio, etc.).
- **No introduzcas incidencias ficticias** que puedan confundirse con reales. En las pruebas, usa
  datos claramente marcados como de prueba, en entornos que no sean de producción. Los del mapa
  están en `tests/datos-prueba/` y solo llegan al navegador mediante interceptación (ADR-0017).
- **No afirmes que se cumple WCAG 2.2 AA** hasta que se haya completado la auditoría manual.
- Todo el término municipal, incluidas urbanizaciones y barrios periféricos.
- Público destinatario: personas con discapacidad física, visual, auditiva o cognitiva, con
  movilidad reducida, personas mayores y familias con carritos infantiles.
- Las incidencias y fotos se **moderan siempre antes de publicarse**.
- Distingue las actuaciones de VXG de las actuaciones **acreditadas** del Ayuntamiento. Nunca
  marques una incidencia como "solucionada" sin comprobarlo.
- La versión publicada se identifica como **versión en desarrollo** mientras `sitio.enDesarrollo` sea `true`.

## Arquitectura (resumen; detalle en `docs/arquitectura.md`)

- **Next.js (App Router) con `output: 'export'`** → GitHub Pages. No hay servidor: no uses rutas
  API, Server Actions, middleware, ISR, `next/image` optimizado ni `cookies()`/`headers()`.
- Para rutas dinámicas usa parámetros de consulta (`/incidencia/?id=`), no `[id]`.
- `basePath` sale de `NEXT_PUBLIC_BASE_PATH` (por defecto `/guadarrama-sin-barreras`; en producción `/`, dominio
  propio, mediante la variable `GSB_BASE_PATH`), con `trailingSlash: true`. Las pruebas deben valer para las dos
  rutas (usa `basePath` o `RUTA_BASE` de `tests/e2e/fixtures.ts`).
  Usa siempre `next/link` o rutas relativas; nunca escribas a mano `/guadarrama-sin-barreras` en el código.
- Fases futuras: Supabase (plan gratuito, sin mecanismos que eviten la pausa del proyecto), con RLS como
  única barrera de seguridad, Edge Functions y Cloudflare Turnstile. Leaflet + OpenStreetMap como
  componente de cliente (`next/dynamic` con `ssr: false`), implementado en F2 (ADR-0015).
- La clave `service_role` de Supabase **nunca** va al navegador ni al repositorio.
- Capa de datos (F1): `supabase/migrations/`. Tablas en el esquema `gsb` (no expuesto) y RPC en `api`.
  Nada de privilegios de escritura para `anon` ni `authenticated`; toda escritura mediante
  funciones `SECURITY DEFINER` con `set search_path = ''`. Detalle en `docs/modelo-de-datos.md`,
  `docs/permisos.md` y `docs/seguridad.md`.
- **Todo cambio de SQL va en una migración nueva** (nunca se editan migraciones ya fusionadas) y
  **con sus pruebas** en `tests/db/`.

## Accesibilidad (objetivo WCAG 2.2 AA)

- HTML semántico, un solo `h1` por página, puntos de referencia, `lang="es"`.
- Todo debe poder usarse con teclado y tener el foco visible (usa los estilos de `globals.css`; no quites `outline`).
- Objetivos táctiles de al menos 24×24 px (recomendado 44×44).
- Nunca transmitas información solo con color.
- Colores: usa **solo los tokens** de `src/app/globals.css`. Si añades o cambias un color, añade el
  par a `tests/unit/contraste.test.ts`.
- El mapa necesitará siempre una **alternativa equivalente en listado** y una forma de elegir la
  ubicación **sin arrastrar**.
- Respeta `prefers-reduced-motion` y no impidas el zoom.

## Comandos

```bash
npm ci                 # instalar dependencias
npm run dev            # desarrollo (http://localhost:3000/guadarrama-sin-barreras/)
npm run lint           # ESLint + jsx-a11y estricto
npm run typecheck      # TypeScript estricto
npm run format         # Prettier (con orden de clases Tailwind)
npm test               # Vitest (unitarias + contraste)
npm run build          # exportación estática en out/ (la que se publica, sin datos)
npm run build:pruebas  # exportación contra la API ficticia datos-prueba.invalid (para e2e)
npm run test:e2e       # Playwright + axe sobre out/ (requiere build previo)
npm run check          # todo lo anterior en orden
npm run test:db        # pruebas de la base de datos (PostgreSQL local; ver docs/desarrollo-en-la-nube.md)
```

- Playwright está **fijado en 1.63.0**, con `overrides.playwright-core`, para coincidir con el
  Chromium preinstalado en el entorno en la nube de Claude Code. No ejecutes `playwright install` allí.
- TypeScript está fijado en **6.0.x** porque `eslint-config-next` 16 aún no admite TS 7.
  ESLint, en 9.x por `eslint-plugin-jsx-a11y`.

## Convenciones

- Idioma: **español** en la interfaz, la documentación, los nombres de componentes y los commits.
- Componentes en `src/components/` (PascalCase) y utilidades en `src/lib/`.
- Configuración del sitio (nombre, lema, versión, navegación) en `src/config/site.ts`.
- Cada decisión técnica relevante se registra en `docs/decisiones/` (ADR).
- Antes de hacer commit: `npm run check` en verde.
