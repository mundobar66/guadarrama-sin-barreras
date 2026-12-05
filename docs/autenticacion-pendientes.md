# Pendientes de autenticación: análisis y soluciones preparadas (GSB-083, GSB-089)

Proyecto `gfijpxokvfbekuqxyjgm`. **Nada de este documento se ha aplicado en producción.** Cada
cambio de configuración necesita una decisión expresa (§6). Lo hace Work o la persona titular en
el panel de Supabase; Claude no tiene acceso.

## 1. Estado de producción (revisado por Work, GSB-083)

| Ajuste                                     | Estado                                       |
| ------------------------------------------ | -------------------------------------------- |
| Versión de Auth (GoTrue)                   | **v2.199.0** (`/auth/v1/health`, 05/12/2026) |
| URL de redirección `/gestion/activar/`     | Configurada, exacta                          |
| Registro público                           | Desactivado (`disable_signup: true`)         |
| TOTP                                       | Activado                                     |
| Límite de sesión AAL1                      | 15 min                                       |
| Longitud mínima de contraseña del servidor | **No visible en el panel** (P-28)            |
| Plantillas «Invite» y «Reset password»     | Predeterminadas (`ConfirmationURL`) (P-29)   |
| SMTP personalizado                         | Desactivado                                  |
| «Secure password change»                   | Desactivado                                  |
| «Require current password»                 | Desactivado                                  |

## 2. Pruebas realizadas (VERIFICADO en local, no en producción)

Banco de pruebas `scripts/auth-local/ejecutar.sh`: GoTrue **v2.199.0** (la misma versión que
producción) y PostgreSQL de Supabase en contenedores, con las plantillas de
`supabase/plantillas-correo/`, mínimo 12 caracteres y TOTP. Un receptor SMTP local guarda los
correos y no envía nada. Las cuentas son ficticias (`@ejemplo.invalid`). La web es la compilación
real (`out/`), manejada con Playwright.

Flujos cubiertos (A–E):

- invitación;
- activación con `token_hash`;
- recuperación, incluida una cuenta invitada sin confirmar;
- alta de TOTP;
- recuperación con TOTP activo (se pide el código antes de cambiar la contraseña);
- enlace usado;
- mínimo de 12 caracteres en el servidor;
- respuesta idéntica para cuentas inexistentes;
- compatibilidad con las plantillas por defecto.

| Configuración ensayada (`GSB_AUTH_EXTRA`)       | Resultado | Control positivo                                                  |
| ----------------------------------------------- | --------- | ----------------------------------------------------------------- |
| Base (como producción hoy, pero con mínimo 12)  | **22/22** | D4: sesión normal cambia contraseña sin la actual → HTTP 200      |
| `UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=true` | **21/21** | (sin D4; ver nota)                                                |
| `UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD=true` | **23/23** | D4 → HTTP 400 `current_password_required`; D5 con la actual → 200 |
| Las dos a la vez                                | **23/23** | Igual que la anterior                                             |

Conclusión: **las dos opciones son compatibles con la activación y la recuperación actuales.** La
web solo cambia contraseñas desde la sesión recién creada por el enlace del correo (tipo
`recovery` o `invite`), y GoTrue no exige ni la contraseña actual ni la reautenticación en ese
caso. Las dos opciones solo afectan a un cambio de contraseña desde una sesión normal, que la web
no ofrece. Son defensa en profundidad: impiden que alguien con una sesión robada cambie la
contraseña.

Nota: el control positivo de «Secure password change» (exigir un código por correo si la sesión
tiene más de 24 h) **no se ha verificado** en local, porque haría falta una sesión de más de 24 h.
Solo está comprobado que activarla no rompe ningún flujo.

## 3. P-28 · Longitud mínima de contraseña en el servidor

- **Problema:** no se puede ver en el panel. Si el servidor sigue en 6, alguien que llame a la API
  directamente con una sesión de recuperación podría fijar una contraseña corta. La web ya exige
  12 en la activación y en la recuperación.
- **Solución:** fijar el valor a 12, aunque ya lo estuviera, porque no se puede leer.
  - Dónde: _Authentication → Sign In / Providers → Email → Minimum password length_.
  - «Password requirements» se deja como esté.
- **Efecto en la cuenta actual:** ninguno. Las contraseñas existentes no se revisan; solo se
  comprueban al fijar una nueva, y la actual se eligió en la web con 12 o más caracteres.
- **Verificación:** D2 en local (el servidor rechaza 11 con `weak_password`). En producción,
  sin crear cuentas, no hay forma segura de comprobarlo desde fuera.

## 4. P-29 · Plantillas con `token_hash`

- **Problema:** con `{{ .ConfirmationURL }}`, el token se consume en cuanto se abre el enlace,
  también cuando lo abre un analizador automático del correo. La persona recibiría entonces «enlace
  caducado».
- **Solución:** pegar las plantillas de `docs/configuracion-auth-supabase.md` §2 en
  _Authentication → Emails → Templates_. Solo «Invite user» y «Reset password»; el `href`, tal cual.
- **Verificación local:** A2, A4, A5 y B2. Con `token_hash`, abrir el enlace no lo consume; solo
  «Continuar». E1–E3: las plantillas actuales siguen funcionando, así que el cambio no rompe nada.
- **Reversible:** sí. Se vuelve a la plantilla por defecto con el botón de restablecer.

## 5. SMTP y P-31 (segundo administrador)

### 5.1 Limitación actual

Sin SMTP personalizado, el correo integrado de Supabase:

- **solo entrega a direcciones de miembros de la organización de Supabase**;
- tiene un límite muy bajo de envíos por hora.

Consecuencias:

- la recuperación de la cuenta actual funciona (verificado en GSB-068);
- una **segunda persona no recibiría la invitación** salvo que se la añada a la organización de
  Supabase, y eso le daría acceso al panel de Supabase, que es mucho más que moderar. **No se
  recomienda.**

### 5.2 Opciones de SMTP (decisión de VXG; no se contrata nada)

| Opción                                                                                           | Coste | Riesgo / requisito                                                                                                |
| ------------------------------------------------------------------------------------------------ | ----- | ----------------------------------------------------------------------------------------------------------------- |
| A. Buzón de VXG ya existente con «contraseña de aplicación» (p. ej. Gmail, `smtp.gmail.com:587`) | 0 €   | Requiere 2FA en ese buzón; límite diario del proveedor, de sobra; la credencial la escribe la titular en el panel |
| B. Proveedor de correo transaccional con plan gratuito                                           | 0 €   | Supone **alta en un servicio nuevo**: requiere autorización                                                       |
| C. Sin SMTP (situación actual)                                                                   | 0 €   | No hay segundo administrador; P-31 queda abierto                                                                  |

Recomendación: **A**. La credencial se introduce solo en _Authentication → Emails → SMTP
Settings_ y nunca en el repositorio ni en el chat. Después hay que probar con una recuperación de
la propia cuenta.

### 5.3 Alta del segundo administrador (tras SMTP)

1. Decisión expresa: quién será y con qué rol (`administrador` o `moderador`).
2. _Authentication → Users → Invite user_ con su correo. Recibe la invitación con `token_hash`,
   elige la contraseña en `/gestion/activar/` y da de alta su TOTP.
3. **Asignación del rol.** `api.asignar_rol(usuario, rol)` existe y exige un administrador con
   aal2, pero **el panel aún no tiene una pantalla de equipo** y la función pide el identificador
   (UUID) del usuario. Opciones:
   - (a) Work ejecuta en el SQL Editor un SQL manual revisado: inserción en
     `gsb.miembros_equipo` con auditoría, verificación previa de la identidad y del usuario por su
     correo, y verificación posterior. Requiere autorización, porque cambia roles;
   - (b) desarrollar una pantalla «Equipo» en el panel que use `api.asignar_rol`. Requiere además
     una RPC nueva para buscar por correo, solo para administración. Es una mejora posterior.
4. Comprobación: la persona entra en el panel con TOTP y ve la bandeja.

## 6. Decisiones que requieren autorización expresa

| #   | Cambio en producción                                          | Recomendación | Riesgo          | Prueba local      |
| --- | ------------------------------------------------------------- | ------------- | --------------- | ----------------- |
| 1   | Longitud mínima 12 (P-28)                                     | Sí            | Ninguno         | D2                |
| 2   | Plantillas `token_hash` (P-29)                                | Sí            | Muy bajo        | A2–A5, B2         |
| 3   | «Secure password change» activado                             | Sí            | Bajo            | 21/21 y 23/23     |
| 4   | «Require current password» activado                           | Sí            | Bajo            | 23/23, D4–D5      |
| 5   | SMTP personalizado, opción A                                  | Sí            | Credencial      | No ensayable aquí |
| 6   | Segundo administrador: persona, rol y vía de asignación (5.3) | Sí, tras 5    | Cambio de roles | Flujos A–C        |

1–4 no dependen entre sí y se pueden hacer en una sola sesión del panel, en unos 5 minutos.
Después conviene una recuperación de la propia cuenta como comprobación, que es el flujo C.
