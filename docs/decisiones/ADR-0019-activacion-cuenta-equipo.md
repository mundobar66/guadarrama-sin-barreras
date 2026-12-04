# ADR-0019 · Activación de la cuenta del equipo y recuperación de la contraseña (GSB-065)

- **Estado:** propuesta (pendiente de revisión).
- **Fecha:** 2026-12-04.

## Contexto

La cuenta de administración se creó por invitación, pero la web no tenía ninguna pantalla para
aceptarla ni para elegir la contraseña (diagnóstico GSB-064). Con la plantilla por defecto,
Supabase consume el token al abrir el enlace y redirige a la «Site URL» (la portada) con la sesión
en el fragmento (`#access_token=…`). La portada no lo procesaba. Resultado: la cuenta quedó sin
confirmar y sin contraseña, y el panel solo respondía «Correo o contraseña incorrectos».

## Decisión

1. **Página `/gestion/activar/`** para invitación (`type=invite`) y recuperación
   (`type=recovery`). No admite ningún otro tipo de enlace.
2. **Enlace con `token_hash`** (plantillas de `supabase/plantillas-correo/`): el token se consume
   con `verifyOtp` **solo al pulsar «Continuar»**, así que los analizadores de correo no lo gastan.
   El token se borra de la barra de direcciones al leerlo y la página no envía `Referer`.
3. **Compatibilidad con el enlace por defecto:** la portada reenvía `#access_token…` y
   `#error_code…` a la página de activación, sustituyendo la entrada del historial.
4. **Sesión del enlace solo en memoria**, con otra clave distinta a la del panel. Se cierra con
   `signOut()` (alcance global) al guardar la contraseña. El panel nunca hereda esa sesión: el
   acceso exige siempre contraseña y TOTP.
5. **Contraseña:** mínimo 12 caracteres (P-28), máximo 72 bytes (límite de bcrypt), confirmación
   doble y opción de mostrarla. Supabase debe exigir también el mínimo de 12 en el servidor.
6. **MFA intacto:** si la cuenta ya tiene TOTP, se pide el código **antes** de cambiar la
   contraseña. Supabase lo exige igualmente (`insufficient_aal`, verificado en local). El alta de
   TOTP en el primer acceso no cambia.
7. **Recuperación desde el panel** («¿Has olvidado la contraseña o no la has creado todavía?») con
   `resetPasswordForEmail`. La respuesta es idéntica exista o no la cuenta; solo se informa del
   límite de envíos. Sirve también para activar una cuenta invitada pendiente: la recuperación la
   confirma (verificado en local).

## Alternativas descartadas

- Fijar la contraseña con la clave `service_role`: otra persona conocería la contraseña y la clave
  saldría del servidor.
- Borrar y recrear el usuario: rompe la trazabilidad (`miembros_equipo`, auditoría).
- `detectSessionInUrl: true` en el panel: consumiría tokens de forma implícita y mezclaría la
  sesión del enlace con la del panel.
- Flujo PKCE: obliga a abrir el enlace en el mismo navegador que lo pidió, y una invitación nunca
  cumple esa condición.

## Consecuencias

- Requiere ajustes manuales en Supabase (`docs/configuracion-auth-supabase.md`) y un despliegue,
  cada uno con su autorización.
- Verificación local reproducible contra Supabase Auth real: `scripts/auth-local/ejecutar.sh`.
- Riesgo residual: quien controle el buzón de la cuenta puede pedir un enlace y cambiar la
  contraseña de una cuenta **sin** TOTP. Con TOTP activo no puede, ni acceder al panel. Por eso el
  alta de TOTP debe completarse en el mismo primer acceso.
