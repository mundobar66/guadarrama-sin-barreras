# ADR-0018 · Lanzamiento mínimo de la F3 (GSB-012-URG)

- **Estado:** propuesta (pendiente de revisión).
- **Fecha:** 2026-12-03.

## Decisión

1. **Recepción** con la Edge Function `enviar-incidencia` (sin registro). Valida los datos,
   aplica un campo trampa contra robots y un límite de envíos por cliente (IP seudonimizada con
   sal) y global, comprueba que las fotos son JPEG y les **elimina los metadatos en el servidor**.
   Las fotos van al bucket privado `fotos-cuarentena`. El navegador ya las recodifica con
   `canvas`, lo que también elimina EXIF y GPS.
2. **Aprobación de fotos** con la Edge Function `aprobar-foto`. Comprueba rol y MFA con el JWT
   de la persona, copia la foto a `fotos-publicas` y registra la aprobación a su nombre.
3. **Puente del servidor:** funciones `api.servidor_*` ejecutables solo por `service_role`
   (migración `20261203110000_lanzamiento.sql`), porque el esquema `gsb` no se expone.
4. **Panel `/gestion/`** con `@supabase/supabase-js`: sesión en `sessionStorage`, TOTP
   obligatorio y permisos comprobados siempre en la base de datos.
5. El formulario **solo se activa** con la conexión configurada **y** los datos legales
   confirmados por VXG en `src/config/legal.ts`. Los datos legales ficticios de las pruebas se
   inyectan solo en `npm run build:pruebas` y no existen en la compilación de producción.

## Riesgos residuales (aceptados para el lanzamiento, a revisar)

- Sin Cloudflare Turnstile todavía; lo mitigan el límite de envíos y el campo trampa (P-23).
- `gsb.purgar_datos_caducados()` aún no está programada (P-24).
- La sesión del panel en `sessionStorage` es vulnerable a un XSS; el sitio no inserta HTML
  externo y React escapa el contenido.
