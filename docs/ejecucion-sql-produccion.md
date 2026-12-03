# Ejecución del SQL definitivo en producción mediante el conector de Supabase (GSB-040)

Procedimiento para la sesión de Claude Code que tenga conectado el conector de Supabase.
**No fusionar la PR #5 ni publicar incidencias. No tocar ningún otro proyecto.**

> **⚠ VÍA DESCARTADA (GSB-042).** Según la documentación oficial de Supabase
> (`build-a-supabase-oauth-integration/mcp-scoped-access.mdx`), los clientes con registro OAuth
> dinámico, como los conectores de Claude, «don't use scoped grants», y `project_ref` «only limits
> which tools the session exposes; it doesn't restrict the OAuth token itself». No se garantiza el
> aislamiento de otros proyectos: **no conectar el conector de Supabase**. Los pasos 1 a 4 siguen
> siendo válidos para cualquier vía futura con acceso limitado a `gfijpxokvfbekuqxyjgm`.

## 0. Alcance del conector (requisito previo)

- URL del conector personalizado, limitada a este proyecto y a la base de datos:
  `https://mcp.supabase.com/mcp?project_ref=gfijpxokvfbekuqxyjgm&features=database`
  (con `project_ref`, el servidor excluye las herramientas de cuenta: listar, crear o pausar proyectos).
- En la autorización OAuth, elegir **solo la organización VXG**.
- Si las herramientas disponibles incluyen otras organizaciones o proyectos (por ejemplo,
  Auditoría Guadarrama o PataBook), **detenerse e informar**.

## 1. Controles previos (todos obligatorios; si uno falla, detenerse)

1. Las herramientas del conector actúan sobre `gfijpxokvfbekuqxyjgm` y no hay herramientas de cuenta.
2. Lectura: `select current_database(), version();` y
   `select clave, valor, aprobado_por_vxg from gsb.configuracion where clave like 'conservacion_%';`
   (esperado: contactos 365 y fotos rechazadas 30, ambos con `aprobado_por_vxg = false`).
3. El archivo `supabase/manual/05-intervencion-unica.sql` (versión 4, GSB-048; 317 líneas) tiene
   SHA-256 `8a68046763d3b43bfbaaea45bf6086e9436d9f2f2e9641a7e58d72f15114a6de`
   (`sha256sum supabase/manual/05-intervencion-unica.sql`). La versión 1 (`99d57dd`, que fijaba
   90 días aprobados) , la versión 2 (`52b84c1`, que no limpiaba la revocación al reactivar) y la versión 3 (`efb4307`, con verificaciones de permisos incompletas) quedan **anuladas**: la aprobación por VXG no está acreditada.

La identidad del proyecto no se puede leer desde SQL (en todos los proyectos de Supabase la base
se llama `postgres` y no hay ninguna variable con la referencia del proyecto). El script la
comprueba con una huella de datos propia de `gfijpxokvfbekuqxyjgm`: la incidencia de prueba
`GSB-2026-000001` recibida el 2026-12-03 13:41:11.86226 UTC (dato público del seguimiento) y la
existencia de `GSB-2026-000002`. Si no coincide, aborta antes de cambiar nada.

## 2. Ejecución (una sola vez)

- Ejecutar el contenido íntegro del archivo, sin modificar, en **una única llamada** de
  ejecución de SQL (no como migración, para no partirlo ni alterarlo).
- Exigir **15 filas «OK»** (14 verificaciones e «INTERVENCIÓN COMPLETADA»).
- Ante **cualquier error**: detenerse, no repetir y comunicar el mensaje exacto (el script hace
  ROLLBACK completo).

## 3. Verificación posterior (solo lectura)

- Ejecutar `supabase/manual/06-verificacion-solo-lectura.sql`
  (SHA-256 `7777c2eddeff9d23fc71dacaa6f798235a10bc0143787751eaca491802e94f3d`).
- Exigir **8 filas «OK»**.
- Comprobar además desde fuera que `GSB-2026-000001` y `000002` siguen sin ser públicas.

## 4. Informe

Un único bloque Markdown copiable, en español, distinguiendo lo verificado de lo no verificado.
