# Correo de la plataforma: recuperación de incidencias, plantillas y entregabilidad (GSB-219)

Decisión técnica: [ADR-0025](decisiones/ADR-0025-recuperacion-por-correo.md). Plantillas de Auth:
[configuracion-auth-supabase.md §2](configuracion-auth-supabase.md).

## 1. Estado

| Elemento                                                    | Estado                                                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Buzón `barreras@vecinosporguadarrama.es` (SiteGround)       | Creado por la persona usuaria. SMTP propio configurado en Supabase Auth (465, SSL).                            |
| Correo de recuperación de contraseña del equipo             | Recibido por la persona usuaria (12/12/2026). Proceso completo: **NO VERIFICADO** (ver §4).                    |
| Plantillas en español                                       | En el repositorio (10). **Pegarlas en el panel** (§3).                                                         |
| Migración `20261212100000_recuperacion_por_correo`          | **Aplicada en producción** (12/12/2026, MCP; no repetir). Verificado: RLS, sin permisos públicos, 0 filas.     |
| Función `recuperar-incidencias`                             | **Desplegada (v1, 12/12/2026)**. Responde 503 (verificado) sin `GSB_RECUPERACION=activada` y `GSB_SMTP_CLAVE`. |
| Web (`/seguimiento/recuperar/`, textos de Privacidad, etc.) | No se anuncia sin la variable del repositorio `GSB_RECUPERACION=activada`.                                     |
| SPF, DKIM y DMARC del dominio                               | **NO VERIFICADO** (la consulta DNS desde el entorno de desarrollo está bloqueada).                             |

## 2. Cómo funciona

1. En «Consultar mi incidencia», **Recuperar mis incidencias** pide el correo.
2. La respuesta es siempre la misma. Si el correo tiene incidencias, llega un enlace válido 30 minutos.
3. El enlace muestra el estado y las fechas de todas las incidencias de ese correo. No muestra códigos
   privados ni datos de contacto.

Límites: 5 solicitudes por conexión y hora, 3 enlaces por correo y hora, 100 solicitudes en total por hora y
20 enlaces no válidos por conexión y hora. Ajustables en `gsb.configuracion` (`recuperacion_*`).

## 3. Activación (intervención agrupada, desde un teléfono Android)

En Chrome, con <https://supabase.com/dashboard/project/gfijpxokvfbekuqxyjgm>. Si algún menú no aparece, usar
«Versión para ordenador» en el menú ⋮ de Chrome.

1. **Plantillas.** _Authentication → Emails → Templates_. Para cada plantilla de
   [configuracion-auth-supabase.md §2](configuracion-auth-supabase.md), copiar el asunto y el HTML y pulsar
   **Save**. Si el panel tiene _Security notifications_, activar las cuatro con su texto.
2. **Contraseña SMTP para la función.** _Edge Functions → Secrets → Add new secret_:
   - nombre `GSB_SMTP_CLAVE`, valor: la contraseña del buzón `barreras@` (la misma que en _SMTP Settings_);
   - no escribirla en el chat ni en GitHub.
3. **Interruptor del servidor.** En la misma pantalla, secreto `GSB_RECUPERACION` con el valor `activada`.
4. **Prueba** (con una incidencia real que tenga ese correo): abrir
   `https://barreras.vecinosporguadarrama.es/seguimiento/recuperar/`, pedir el enlace y abrirlo. Si no llega
   en 5 minutos, mirar _Edge Functions → recuperar-incidencias → Logs_ (aparece `correo` y el motivo, nunca la
   dirección).
5. **Anunciarla en la web.** En GitHub, _Settings → Secrets and variables → Actions → Variables → New
   repository variable_: `GSB_RECUPERACION` = `activada`. Después, _Actions → Deploy → Run workflow_.

**Desactivar en una emergencia:** borrar el secreto `GSB_RECUPERACION` en Supabase (la función responde 503 al
momento) y la variable del repositorio (la web deja de anunciarla en el siguiente despliegue).

## 4. Comprobaciones pendientes del correo (persona usuaria)

- **Proceso completo de recuperación de contraseña del equipo:** pedir el enlace en `/gestion/`, abrirlo, pulsar
  **Continuar**, elegir contraseña y entrar con el código TOTP. Si ya se ha hecho, anotar la fecha.
- **SPF, DKIM y DMARC** (SiteGround, _Site Tools → Email → Authentication_): SPF y DKIM activados para
  `vecinosporguadarrama.es`. DMARC: si no existe, añadir en _Domain → DNS Zone Editor_ un registro TXT
  `_dmarc` con `v=DMARC1; p=none; rua=mailto:barreras@vecinosporguadarrama.es` (solo informa, no bloquea).
  Comprobación sencilla: enviarse un correo de recuperación a Gmail, _⋮ → Mostrar original_ y ver
  `SPF: PASS`, `DKIM: PASS` y `DMARC: PASS`.
- **Límites de envío** (NO VERIFICADOS):
  - Supabase Auth con SMTP propio aplica su propio límite de correos por hora (_Authentication → Rate
    Limits_); anotar el valor.
  - SiteGround limita los correos salientes por hora según el plan; anotar el valor de la cuenta.
  - La función de recuperación envía como máximo 100 por hora (límite global de la base de datos).
- **Puerto 465 desde las Edge Functions:** Supabase bloquea los puertos 25 y 587; el 465 debería funcionar.
  NO VERIFICADO hasta la prueba del paso 4.

## 5. Segundo administrador (P-31)

Con el SMTP propio ya se pueden enviar invitaciones. El procedimiento sigue en `docs/seguridad.md` §3 y
`docs/activaciones-pendientes.md`. Requiere que VXG designe a la persona y que la variable `GSB_EQUIPO` se active
tras su autorización. La invitación usa la plantilla «Invite user».
