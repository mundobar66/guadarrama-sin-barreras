# Configuración manual de Supabase Auth para el acceso del equipo (GSB-065)

Ajustes que **una persona con acceso al panel de Supabase** debe hacer en el proyecto
`gfijpxokvfbekuqxyjgm` para que la invitación y la recuperación de la contraseña lleven a la
página `/gestion/activar/`. **Ninguno toca SQL, roles, permisos, RLS ni MFA.** Cada cambio en
producción requiere autorización expresa de la dirección.

En el teléfono (Chrome): abrir <https://supabase.com/dashboard/project/gfijpxokvfbekuqxyjgm>, menú
**⋮ → Sitio de escritorio**, porque el panel de Supabase se maneja mejor así.

## 1. URL del sitio y URL de redirección permitidas

_Authentication → URL Configuration_

| Ajuste            | Valor                                                       |
| ----------------- | ----------------------------------------------------------- |
| **Site URL**      | `https://barreras.vecinosporguadarrama.es/` (con `/` final) |
| **Redirect URLs** | `https://barreras.vecinosporguadarrama.es/gestion/activar/` |

- La barra final de la Site URL es **imprescindible**: las plantillas escriben
  `{{ .SiteURL }}gestion/activar/…`.
- Se añade la dirección exacta, sin comodines (`*`).
- Dominio propio desde GSB-115. La dirección antigua de github.io
  (`…github.io/guadarrama-sin-barreras/gestion/activar/`) puede seguir en la lista durante la
  transición, porque redirige al dominio, pero la **Site URL** debe ser la del dominio propio: los
  enlaces de los correos se construyen con ella.

## 2. Plantillas de correo (todas en español, GSB-219)

_Authentication → Emails → Templates_ (y, si el panel lo ofrece, _Security notifications_, que se
activan con su interruptor). Los textos de origen están en `supabase/plantillas-correo/` y una
prueba comprueba que coinciden con esta guía. Los `href` deben copiarse tal cual. Los flujos que la
plataforma no usa (registro, enlace de acceso y cambio de correo) llevan un aviso sin enlace.
Los nombres de las variables de los avisos de seguridad no se usan: NO VERIFICADO cuáles admite el panel.

### Invite user

Archivo: `invitacion.html` · Asunto: `Invitación al equipo de moderación de Guadarrama sin barreras`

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
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Reset password

Archivo: `recuperacion.html` · Asunto: `Crear o restablecer tu contraseña · Guadarrama sin barreras`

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
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Reauthentication

Archivo: `reautenticacion.html` · Asunto: `Código de verificación · Guadarrama sin barreras`

```html
<h2>Código de verificación</h2>
<p>Escribe este código para confirmar el cambio en tu cuenta de Guadarrama sin barreras:</p>
<p><strong>{{ .Token }}</strong></p>
<p>Caduca en unos minutos. Si no lo has pedido tú, ignora este correo y cambia tu contraseña.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Change email address

Archivo: `cambio-correo.html` · Asunto: `Cambio de correo de tu cuenta · Guadarrama sin barreras`

```html
<h2>Cambio de correo de tu cuenta</h2>
<p>
  Se ha pedido cambiar el correo de tu cuenta del equipo de moderación de Guadarrama sin barreras.
  Este cambio solo lo hace la administración.
</p>
<p>Si no lo has pedido tú, no hagas nada y avisa a la administración de Vecinos por Guadarrama.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Confirm sign up

Archivo: `confirmacion-registro.html` · Asunto: `Correo no esperado · Guadarrama sin barreras`

```html
<h2>Correo no esperado</h2>
<p>
  Guadarrama sin barreras no admite registros: las cuentas del equipo de moderación solo se crean
  por invitación.
</p>
<p>Si no esperabas este correo, ignóralo. No tienes que hacer nada.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Magic link

Archivo: `enlace-acceso.html` · Asunto: `Correo no esperado · Guadarrama sin barreras`

```html
<h2>Correo no esperado</h2>
<p>Guadarrama sin barreras no usa enlaces de acceso: el equipo entra con contraseña y código.</p>
<p>Si no esperabas este correo, ignóralo. No tienes que hacer nada.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Password changed (aviso de seguridad)

Archivo: `aviso-contrasena-cambiada.html` · Asunto: `Tu contraseña ha cambiado · Guadarrama sin barreras`

```html
<h2>Tu contraseña ha cambiado</h2>
<p>
  Se ha cambiado la contraseña de tu cuenta del equipo de moderación de Guadarrama sin barreras.
</p>
<p>Si no has sido tú, avisa cuanto antes a la administración de Vecinos por Guadarrama.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### Email address changed (aviso de seguridad)

Archivo: `aviso-correo-cambiado.html` · Asunto: `El correo de tu cuenta ha cambiado · Guadarrama sin barreras`

```html
<h2>El correo de tu cuenta ha cambiado</h2>
<p>Se ha cambiado el correo de tu cuenta del equipo de moderación de Guadarrama sin barreras.</p>
<p>Si no has sido tú, avisa cuanto antes a la administración de Vecinos por Guadarrama.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### MFA factor enrolled (aviso de seguridad)

Archivo: `aviso-verificacion-anadida.html` · Asunto: `Nueva verificación en dos pasos · Guadarrama sin barreras`

```html
<h2>Nueva verificación en dos pasos</h2>
<p>
  Se ha añadido un método de verificación en dos pasos a tu cuenta del equipo de moderación de
  Guadarrama sin barreras.
</p>
<p>Si no has sido tú, avisa cuanto antes a la administración de Vecinos por Guadarrama.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
```

### MFA factor unenrolled (aviso de seguridad)

Archivo: `aviso-verificacion-eliminada.html` · Asunto: `Verificación en dos pasos eliminada · Guadarrama sin barreras`

```html
<h2>Verificación en dos pasos eliminada</h2>
<p>
  Se ha eliminado un método de verificación en dos pasos de tu cuenta del equipo de moderación de
  Guadarrama sin barreras.
</p>
<p>Si no has sido tú, avisa cuanto antes a la administración de Vecinos por Guadarrama.</p>
<p>Guadarrama sin barreras · Vecinos por Guadarrama</p>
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

1. La persona titular abre <https://barreras.vecinosporguadarrama.es/gestion/>.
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
