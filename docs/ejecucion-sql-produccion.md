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
3. El archivo `supabase/manual/05-intervencion-unica.sql` del commit `99d57dd` tiene SHA-256
   `ad6c13cd788b3b67fce4ff7eb6d8e45708dd063849968b372b503f14110bb2b0`
   (`git show 99d57dd:supabase/manual/05-intervencion-unica.sql | sha256sum`).

## 2. Ejecución (una sola vez)

- Ejecutar el contenido íntegro del archivo, sin modificar, en **una única llamada** de
  ejecución de SQL (no como migración, para no partirlo ni alterarlo).
- Exigir **14 filas «OK»**, incluida «INTERVENCIÓN COMPLETADA».
- Ante **cualquier error**: detenerse, no repetir y comunicar el mensaje exacto (el script hace
  ROLLBACK completo).

## 3. Verificación posterior (solo lectura)

- Ejecutar `supabase/manual/06-verificacion-solo-lectura.sql`
  (SHA-256 `5df35081635550c801ff857fc928df2718fff9fa3be523c3f5f29ec9ae36692b`).
- Exigir **6 filas «OK»**.
- Comprobar además desde fuera que `GSB-2026-000001` y `000002` siguen sin ser públicas.

## 4. Informe

Un único bloque Markdown copiable, en español, distinguiendo lo verificado de lo no verificado.
