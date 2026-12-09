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
| Longitud mínima de contraseña del servidor | **12, verificada en producción (GSB-106)**   |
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

## 3. P-28 · Longitud mínima de contraseña en el servidor (CERRADA, GSB-106)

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

### 5.3 Alta del segundo administrador (GSB-095; reactivación preparada en GSB-199)

La sección **«Equipo (solo administración)»** del panel se retiró en la puesta en servicio (GSB-106) por el riesgo
de P-40. **En GSB-199 vuelve al código** (`EquipoAdministracion.tsx`), pero detrás de un interruptor (`src/config/gestion.ts`).
**No aparece en la web publicada** mientras no exista la variable del repositorio `GSB_EQUIPO = activado`.

Usa `api.asignar_rol` y `api.revocar_rol`. Con la migración `20261209100000` (P-40), además de exigir aal2, impedir
cambiar el propio rol y auditar a quien actúa, estas funciones se serializan y nunca dejan el proyecto sin
administración.

Para confirmar hay que marcar una casilla y escribir los 8 primeros caracteres del identificador. Pruebas:

- 4 unitarias en `tests/unit/equipo.test.ts`;
- 2 del interruptor en `tests/unit/config-gestion.test.ts`;
- 3 e2e en escritorio y móvil en `tests/e2e/gestion.spec.ts`.

**Nadie crea cuentas ni asigna roles sin decisión expresa de VXG.** Orden de los pasos, cada uno con su autorización:

1. **SQL 17 aplicado** (`docs/procedimiento-sql-17.md`), a cargo de la segunda sesión. La consulta 18 debe decir
   `APLICADA`.
2. **Activar la sección.** Desde el teléfono, en Chrome, con «Versión para ordenador»:
   - GitHub → repositorio → _Settings → Secrets and variables → Actions → Variables → New repository variable_:
     nombre `GSB_EQUIPO`, valor `activado`;
   - después, _Actions → Desplegar en GitHub Pages → Run workflow_.

   Para retirarla: borrar la variable y volver a desplegar.

3. **VXG decide** quién será la persona y con qué rol (`moderador` o `administrador`).
4. **SMTP personalizado** (§5.2, opción A). Sin él, la invitación no llega a quien no sea miembro de la organización
   de Supabase.
5. **Invitación.** En Supabase: _Authentication → Users → Invite user_, con el correo de esa persona. Lo hace la
   segunda sesión o la persona titular.
6. **Primer acceso.** La persona abre el correo, pulsa «Continuar», elige su contraseña y da de alta su segundo factor
   la primera vez que entra en `/gestion/`. Todavía no ve nada, porque no tiene rol.
7. **UID.** Se copia de _Authentication → Users_ y se entrega a la persona titular. El UID no es secreto.
8. **Asignación.** La persona titular, en el panel → «Equipo», pega el UID, elige el rol, marca la comprobación,
   escribe los 8 primeros caracteres y pulsa **Asignar el rol**.
9. **Comprobación.** La nueva persona entra con su segundo factor y ve la bandeja. La auditoría registra
   `asignar_rol`.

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

## 7. Procedimiento único para Work: D3 (solo con autorización expresa)

Desde el teléfono, con Chrome en «Sitio de escritorio», en <https://supabase.com/dashboard>,
proyecto `gfijpxokvfbekuqxyjgm`. **No tocar ningún otro ajuste ni ningún otro proyecto.**

Antes de cambiar nada, anotar o capturar el valor actual de cada ajuste para poder volver atrás.

1. **Longitud mínima (P-28).** _Authentication → Sign In / Providers → Email_ →
   «Minimum password length» = `12` → **Save**.
2. **Plantillas (P-29).** _Authentication → Emails → Templates_:
   - «Invite user»: asunto y cuerpo de `docs/configuracion-auth-supabase.md` §2 → **Save**;
   - «Reset password»: igual → **Save**.

   No cambiar las demás plantillas.

3. **Secure password change.** En la misma pantalla de _Email_, activar «Secure password change»
   → **Save**.
4. **Require current password.** Activar «Require current password when updating» → **Save**.
   El nombre exacto puede variar con la versión del panel.
5. **Comprobación final (la hace la persona titular, unos 2 minutos):**
   - en `/gestion/`, pulsar «¿Has olvidado la contraseña…?»;
   - llega un correo cuyo enlace contiene `token_hash=` y `/gestion/activar/`;
   - pulsar «Continuar», escribir el código de 6 cifras y elegir una contraseña nueva de 12 o más
     caracteres;
   - entrar con ella y el código.

   Es el flujo C, verificado en local con estos mismos ajustes (23/23).

6. **Si algo falla:** restaurar los valores anotados (las plantillas tienen «Reset to default») e
   informar con la captura del error. No reintentar otros cambios.

Resultado esperado para el informe: los 4 ajustes guardados y la comprobación final correcta.
