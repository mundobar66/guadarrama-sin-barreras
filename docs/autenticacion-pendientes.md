# Pendientes de autenticación: SMTP y segundo administrador (GSB-215)

Proyecto exclusivo `gfijpxokvfbekuqxyjgm`, organización `dkuvjwjwdwiwfxvxmbgt` (VXG).
**Actualización documental del 10/12/2026, sin cambios de producción.** P-40 ya está aplicado;
SMTP y el alta de una segunda persona siguen pendientes. Las comprobaciones de GSB-212 del
09/12/2026 acreditan una administración activa con TOTP, ninguna moderación y SMTP personalizado
desactivado. No se repiten SQL 17 ni operaciones ya verificadas.

La preparación puede hacerse con el navegador en la nube y el teléfono Android, sin el ordenador
encendido. Las decisiones y los pasos privados se agrupan en
[`activaciones-pendientes.md`](activaciones-pendientes.md). No se crean cuentas, credenciales ni
roles con la autorización de preparación GSB-215.

## 1. Configuración de referencia

Salvo SMTP y el recuento de equipo confirmados en GSB-212, los valores siguientes son la
**evidencia histórica de GSB-083/106**; no equivalen a una nueva lectura del panel. Antes de cambiar
un ajuste, leer su valor actual y registrar solo metadatos. No capturar claves ni enlaces de acceso.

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

Banco de pruebas `scripts/auth-local/ejecutar.sh`: GoTrue **v2.199.0** (versión de producción en GSB-083) y PostgreSQL de Supabase en contenedores, con las plantillas de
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
| Base de referencia, mínimo 12                   | **22/22** | D4: sesión normal cambia contraseña sin la actual → HTTP 200      |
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

### 5.2 SMTP con el buzón ya existente: propuesta pendiente de autorización

Se propone el buzón institucional ya designado, `secretariageneralvxg@gmail.com`, sin alta en
otro proveedor ni contratación. No se da por comprobada la disponibilidad de una contraseña de
aplicación en esta cuenta ni su cuota de envío restante.

| Campo previsto       | Valor / comprobación previa                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Remitente y usuario  | Buzón institucional completo, previa confirmación de VXG                                                                     |
| Nombre del remitente | Guadarrama sin barreras                                                                                                      |
| Servidor y puerto    | `smtp.gmail.com`, `587`, conexión STARTTLS; comprobar compatibilidad en el panel antes de guardar                            |
| Contraseña           | Contraseña de aplicación exclusiva para Supabase Auth, introducida por la persona titular solo en el campo secreto del panel |
| Límite               | Leer el límite efectivo de Supabase Auth y del buzón; mantenerlo conservador, sin ampliar cuotas automáticamente             |

La contraseña de aplicación requiere verificación en dos pasos y puede no estar disponible según
la protección o política de la cuenta. **No se desactiva MFA ni Protección Avanzada para conseguirla.**
Si no está disponible, se detiene esta vía y se plantea una alternativa gratuita para autorización,
sin dar de alta otro servicio. No usar la contraseña principal del buzón. Esta credencial permite
actuar como el buzón y no está limitada a una sola invitación: VXG debe conocer ese alcance.

La persona titular conserva la credencial en su gestor seguro, fuera de GitHub, y la introduce en
_Authentication → Emails → SMTP Settings_ mediante control privado. El agente no debe leer el
valor, el portapapeles ni capturas del campo. Si el entorno no ofrece entrada privada sin revelar
el secreto, se difiere ese único paso. Nunca se pide por chat ni se añade a SQL, informes o repositorio.

Tras el guardado autorizado, probar la entrega con la **invitación real autorizada** de §5.3:
solo una solicitud y resultado agregado. No se restablece ni cambia la contraseña de la única
administración para probar SMTP. Un fallo detiene el alta; se revisa el código de error sin tokens,
no se repite una invitación cuyo envío sea incierto sin comprobar antes usuario y registros.
Volver a SMTP desactivado requiere restaurar el ajuste previo y, si se abandona la vía, revocar
únicamente la nueva contraseña de aplicación; no cambiar la contraseña del buzón.

Fuentes oficiales consultadas el 10/12/2026:
[SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) y
[contraseñas de aplicación de Google](https://support.google.com/mail/answer/185833?hl=es).
El servicio integrado de Supabase está limitado a miembros de su organización; no debe añadirse
la segunda persona al panel de Supabase como solución al correo. El proveedor SMTP no garantiza
por sí solo que el mensaje llegue: hay que verificar recepción, enlace y acceso real.

### 5.3 Incorporación de una segunda persona (P-31; requisito P-40 cumplido)

**Verificado en GSB-212 (09/12/2026):** SQL 17 aplicado, seis filas correctas; SQL 18 `APLICADA`.
No se vuelve a aplicar ni se revierte. La serialización de `api.asignar_rol` y `api.revocar_rol`
impide que dos revocaciones concurrentes dejen cero administraciones.

La sección «Equipo» depende de `GSB_EQUIPO=activado` y de su despliegue. Su estado visible debe
comprobarse antes de cambiar ninguna variable: la existencia del código no acredita que esté
publicada. No activar ni redesplegar si ya está operativa. Si falta, presentar ese cambio concreto
para autorización junto al alta; no ejecutar SQL manual de asignación como atajo.

Orden preparado, **sin ejecutar**:

1. VXG designa expresamente persona, correo y rol. Para resolver la continuidad de P-31 tiene
   que elegir `administrador`; `moderador` no sustituye a otra administración. El alta es personal,
   no se comparte la cuenta existente ni se añade acceso a la organización Supabase.
2. Antes de invitar, constancia del compromiso individual firmado y recibido por VXG
   ([modelo](acuerdos-vxg/compromiso-individual-moderacion.md)), guardado fuera del repositorio.
   Confirmar la incorporación de la ficha al RAT y las instrucciones de uso exclusivamente
   para incidencias. No publicar nombres, firmas ni documentos en esta documentación.
3. Confirmar SMTP y plantillas actuales. Si se autorizan plantillas `token_hash`, utilizar
   [las plantillas versionadas](configuracion-auth-supabase.md), sin alterar otros ajustes Auth.
   No confundir las pruebas locales de §2 con validación en producción.
4. Con autorización del alta y correo confirmado, _Authentication → Users → Invite user_.
   Comprobar antes que no exista ya la persona para evitar duplicados. Registrar solo el resultado,
   nunca el enlace ni el token del correo.
5. La nueva persona abre su invitación desde Android, pulsa «Continuar», fija su propia contraseña
   y registra TOTP. Si solo tiene ese teléfono, usar la alternativa de introducción manual en su
   autenticador, si la pantalla la ofrece; la semilla y el QR son secretos y no se envían al chat.
   Hasta tener rol no ve la bandeja. Si el flujo móvil no permite custodiar el factor con seguridad,
   posponer este paso sin otorgar privilegios.
6. Preparar custodia independiente de contraseña y TOTP. La copia cifrada de KeePassXC declarada
   en GSB-075 corresponde a la cuenta actual; no acredita la recuperación de la cuenta nueva.
   Cada persona comprueba su propio medio de recuperación fuera de GitHub y del chat. No retirar
   el TOTP de la cuenta actual ni compartir una semilla para completar la incorporación.
7. La administración actual mantiene su sesión AAL2, comprueba el UID en _Authentication → Users_
   y usa «Equipo»: rol autorizado, casilla de confirmación y ocho primeros caracteres del UID.
   El UID no es una contraseña, pero no es necesario publicarlo en informes.
8. La nueva persona prueba acceso propio con TOTP y visibilidad según rol; revisar el recuento de
   administraciones y la existencia de la acción `asignar_rol` sin extraer datos personales.
   No ensayar revocaciones cruzadas en producción ni retirar a la administración existente.

Si falla SMTP, invitación, TOTP o asignación, detenerse y conservar el acceso actual. Ante un
resultado incierto leer el estado de usuario/rol antes de repetir. La retirada de una cuenta o rol
y cualquier recuperación de MFA necesitan alcance y autorización expresos.

## 6. Decisiones y límites de la preparación GSB-215

| Operación                                             | Estado y autorización necesaria                                                                            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Mínimo 12 (P-28)                                      | Cerrado GSB-106; no volver a cambiar por rutina                                                            |
| P-40 SQL 17                                           | Aplicado y comprobado GSB-212; no repetir                                                                  |
| Plantillas `token_hash` (P-29)                        | Comparar estado actual; presentar cambio concreto si aún falta                                             |
| «Secure password change» / «Require current password» | Ensayados localmente; fuera de la preparación SMTP, sin autorización nueva de cambios                      |
| SMTP del buzón existente                              | Propuesta de §5.2; confirmar disponibilidad, alcance y entrada privada antes de crear credencial o guardar |
| Segunda administración                                | Persona/correo/rol expresos, compromiso firmado, RAT, TOTP y custodia antes de completar §5.3              |
| Copias o purgas                                       | Procedimientos independientes; este documento no autoriza su activación                                    |

## 7. Intervención mínima desde Android

Agrupar en una sesión del titular las decisiones no secretas y la introducción privada de SMTP;
una segunda sesión corresponde a la nueva persona para contraseña/TOTP. Se puede hacer con el
ordenador apagado si el navegador en la nube ofrece control privado y las pantallas funcionan en
Android. No es requisito encender el ordenador para decidir, firmar o introducir SMTP. Si la
custodia segura disponible solo está en ese ordenador, dejar el secreto y el alta pendientes.

Las decisiones pueden comunicarse sin secretos. Las contraseñas, códigos, semilla TOTP, QR,
correos con enlaces de acceso y documentos firmados se gestionan solo en sus canales privados.
El parte final incluirá ajustes guardados, entrega comprobada y recuentos de equipo, sin esos datos.
