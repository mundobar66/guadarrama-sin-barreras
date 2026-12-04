# Configuración manual de Supabase Auth para el acceso del equipo (GSB-065)

Ajustes que **una persona con acceso al panel de Supabase** debe hacer en el proyecto
`gfijpxokvfbekuqxyjgm` para que la invitación y la recuperación de la contraseña lleven a la
página `/gestion/activar/`. **Ninguno toca SQL, roles, permisos, RLS ni MFA.** Cada cambio en
producción requiere autorización expresa de la dirección.

En el teléfono (Chrome): abrir <https://supabase.com/dashboard/project/gfijpxokvfbekuqxyjgm>, menú
**⋮ → Sitio de escritorio**, porque el panel de Supabase se maneja mejor así.

## 1. URL del sitio y URL de redirección permitidas

_Authentication → URL Configuration_

| Ajuste            | Valor                                                                          |
| ----------------- | ------------------------------------------------------------------------------ |
| **Site URL**      | `https://mundobar66.github.io/guadarrama-sin-barreras/` (con `/` final)        |
| **Redirect URLs** | añadir `https://mundobar66.github.io/guadarrama-sin-barreras/gestion/activar/` |

- La barra final de la Site URL es **imprescindible**: las plantillas escriben
  `{{ .SiteURL }}gestion/activar/…`.
- Se añade la dirección exacta, sin comodines (`*`).

## 2. Plantillas de correo

_Authentication → Emails → Templates_. Se cambian **solo** «Invite user» y «Reset password».
Los textos de origen están en `supabase/plantillas-correo/invitacion.html` y
`recuperacion.html`, que son los que se prueban. Los textos pueden ajustarse, pero el `href` debe
copiarse tal cual.

### Invite user

Asunto: `Invitación al equipo de moderación de Guadarrama sin barreras`

```html
<h2>Invitación al equipo de moderación</h2>
<p>
  Vecinos por Guadarrama te ha invitado a moderar las incidencias de accesibilidad de Guadarrama sin
  barreras.
</p>
<p>Pulsa el enlace, después «Continuar», y elige tu contraseña. Nadie más la conocerá.</p>
<p>
  <a href="{{ .SiteURL }}gestion/activar/?token_hash={{ .TokenHash }}&type=invite"
    >Activar mi cuenta y elegir mi contraseña</a
  >
</p>
<p>El enlace caduca y solo se puede usar una vez. Si no esperabas este correo, ignóralo.</p>
```

### Reset password

Asunto: `Crear o restablecer tu contraseña · Guadarrama sin barreras`

```html
<h2>Crear o restablecer tu contraseña</h2>
<p>
  Has pedido un enlace para elegir la contraseña de tu cuenta del equipo de moderación de Guadarrama
  sin barreras.
</p>
<p>Pulsa el enlace, después «Continuar», y elige tu contraseña.</p>
<p>
  <a href="{{ .SiteURL }}gestion/activar/?token_hash={{ .TokenHash }}&type=recovery"
    >Elegir mi contraseña</a
  >
</p>
<p>
  El enlace caduca y solo se puede usar una vez. Si no lo has pedido tú, ignora este correo: tu
  contraseña no cambia.
</p>
```

¿Por qué `token_hash` y no `{{ .ConfirmationURL }}`? Con el enlace por defecto, Supabase consume el
token en cuanto **cualquiera** abre el enlace, incluidos los analizadores automáticos de los
servicios de correo, y después redirige a la portada. Con `token_hash`, el enlace solo se consume
cuando la persona pulsa «Continuar» en `/gestion/activar/`.

## 3. Contraseña mínima de 12 caracteres (P-28)

_Authentication → Providers → Email_, o _Authentication → Sign In / Providers_ según la versión
del panel:

- **Minimum password length:** `12`.
- **Password requirements:** dejar el valor por defecto. La web no exige símbolos ni dígitos y
  recomienda frases largas. Si se endurecen, la web muestra el error del servidor, sin otro efecto.

## 4. Comprobaciones (sin cambios)

- _Authentication → Multi-Factor_: **TOTP activado** (verificado desde fuera el 04/12/2026).
- _Authentication → Providers → Email_: «Allow new users to sign up» **desactivado**.
- _Email OTP Expiration_: anotar el valor. La web no depende de él. NO VERIFICADO.
- _Authentication → Emails → SMTP Settings_: con el servidor de correo integrado de Supabase hay
  un límite bajo de envíos por hora. NO VERIFICADO en este proyecto. Si un correo no llega, mirar
  _Logs → Auth_ antes de reintentar. **No se contrata ningún servicio de correo** sin autorización.

## 5. Activación de la cuenta de administración (después de 1–3 y del despliegue)

1. La persona titular abre <https://mundobar66.github.io/guadarrama-sin-barreras/gestion/>.
2. Pulsa **«¿Has olvidado la contraseña o no la has creado todavía?»**, escribe su correo y pulsa
   **Enviar el enlace**.
   - Alternativa: _Authentication → Users → (usuario) → Send password recovery_.
   - **No se borra ni se reinvita al usuario.**
3. Abre el correo, pulsa el enlace, después **Continuar**, y elige su contraseña (12 caracteres
   como mínimo).
   - Verificado en local: la recuperación también **confirma** una cuenta invitada que no
     llegó a confirmarse.
4. La web vuelve al panel. Entra con correo y contraseña, escanea el QR con su app de
   autenticación y escribe el código de 6 cifras.
5. Comprobación en _Authentication → Users_: «Confirmed» y «Last sign in» con fecha.

Si la cuenta ya tuviera TOTP, la página de activación pide el código **antes** de cambiar la
contraseña. El propio Supabase lo exige: `insufficient_aal`, verificado en local.

## 6. Verificación local realizada (no es producción)

Supabase Auth `supabase/gotrue:v2.186.0` y PostgreSQL `supabase/postgres:17.12.0.006` en
contenedores locales, con estas plantillas, mínimo 12, TOTP activo y registro desactivado. Las
cuentas eran ficticias (`@ejemplo.invalid`) y un receptor SMTP local guardaba los correos sin
enviarlos.

Resultado del 04/12/2026: **21/21 comprobaciones correctas**:

- invitación;
- recuperación de una cuenta invitada sin confirmar;
- enlace que no se consume al abrirlo;
- enlace reutilizado rechazado;
- alta y verificación de TOTP hasta `aal2`;
- recuperación con TOTP;
- contraseña de 11 caracteres rechazada;
- respuesta idéntica para cuentas inexistentes;
- enlace con la plantilla por defecto reenviado desde la portada.

Para reproducirla hace falta Docker y `npm run build:pruebas` previo:
`bash scripts/auth-local/ejecutar.sh`. No forma parte de `npm run check` porque necesita Docker.
