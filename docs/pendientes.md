# Pendientes registrados

Fuente: GSB-004, GSB-008 y GSB-010 (03/12/2026); revisión en GSB-215/216 (10/12/2026), sobre evidencia GSB-212. Hasta que todos estén
resueltos y se complete la auditoría, **no se declara conformidad con WCAG 2.2 AA**.

## GSB-223 · Preparación sin intervención del usuario (12/12/2026)

En rama de revisión; **no cambia producción** ni los ajustes de Supabase (delegados en Claude Supabase).
Recuperación por correo, copias y purgas siguen **sin activar**.

- **Normas y Aviso legal** simplificados (Normas con desplegable «Moderación y actuaciones»).
- **P-01/P-21 resueltos (PR #30, 570 pruebas en verde):** proyectos `firefox`, `webkit` e `iphone` en Playwright y trabajo «Firefox y WebKit» en el CI
  (`GSB_E2E_NAVEGADORES`). RLS contra Supabase real (P-14) sigue pendiente.
- **P-04 resuelto (GSB-224):** Lighthouse CI (`lighthouserc.cjs`, trabajo «Lighthouse» del CI) en ocho páginas;
  accesibilidad 100 en todas (bloqueante); el SEO de Seguimiento y Recuperar es bajo a propósito (`noindex`).
- **Auditoría automática** ampliada a Normas, Aviso legal, Consultar y Recuperar. Protocolo manual para TalkBack,
  VoiceOver y NVDA en `docs/pruebas-lectores-pantalla.md` (P-02, P-03, P-09 y P-20 siguen **sin realizar**).
- **SMTP desde Edge Functions:** cliente probado con Deno 2.9.9 contra un servidor SMTPS local y contra el servidor
  real (saludo, EHLO y AUTH PLAIN, sin enviar); nuevo tiempo máximo de 20 s (`GSB_SMTP_TIEMPO_MS`). Salida al puerto 465 **desde Supabase: VERIFICADA** (12/12/2026, `diagnostico-smtp`, 545 ms; `docs/recuperacion-por-correo.md` §6). `recuperar-incidencias` v2 desplegada y en 503.
- **P-15/P-23 Turnstile:** preparado y apagado (ADR-0026, `docs/turnstile.md`). Requiere una cuenta gratuita de
  Cloudflare, redesplegar `enviar-incidencia` desde `main` (`recuperar-incidencias` v2 ya lo incluye) y la prueba del reto con lectores.
- **P-41:** resumen de claves y primera restauración en `docs/copias-primera-restauracion-simplificada.md`.
- **P-10 resuelto:** `actions/configure-pages@v6` y `actions/deploy-pages@v5` (Node 24, mismas entradas).

## GSB-219 · Continuidad integral (12/12/2026)

Claude asume desarrollo, operación técnica (incluido Supabase), pruebas y documentación; Work deja de intervenir.

- **Verificado en producción (12/12/2026, solo lectura):** P-40 aplicada; 0 incidencias, fotos y contactos;
  1 administración con TOTP; plazos sin aprobar; `gsb_copias` NOLOGIN y sin clave pública; solo el cron
  `gsb-purga-diaria`; funciones `aprobar-foto` v4, `enviar-incidencia` v7 y `exportar-fotos` v2 (`purgar-archivos` no
  desplegada); recepción abierta (`verificar-recepcion`: CORRECTO).
- **SMTP propio:** buzón `barreras@vecinosporguadarrama.es` (SiteGround) configurado en Supabase Auth por la persona
  usuaria; correo de recuperación recibido. Plantillas en español listas para pegar (10). Entregabilidad y límites:
  NO VERIFICADOS (`docs/recuperacion-por-correo.md` §4).
- **Web simplificada:** menos texto, botones de acción, ayudas «?» accesibles (componente `Ayuda`), validación al
  salir de cada campo, Privacidad por capas (desplegables nativos).
- **P-50 Recuperación por correo** (ADR-0025): implementada y probada; migración `20261212100000` **aplicada en
  producción** (no repetir) y función `recuperar-incidencias` v1 desplegada, que responde 503; **desactivada** (dos interruptores). Activación
  en `docs/recuperacion-por-correo.md` §3.
- **P-51 Antiabuso:** Turnstile (P-15/P-23) sigue sin implementar: requiere una cuenta de Cloudflare y una prueba de
  accesibilidad del reto. Mientras tanto: límites por IP seudonimizada (`cf-connecting-ip`), globales y trampas para
  robots en el envío y en la recuperación.

## Estado de producción (GSB-212, verificado el 09/12/2026)

- PR #26 fusionada en `main` (`7038196`). Web publicada y **recepción abierta**; no se modifica en GSB-215.
- P-40 aplicado y verificado: SQL 17 con seis filas OK y SQL 18 APLICADA. No repetir la intervención.
- P-27 corregido y desplegado: `enviar-incidencia` v7, `GSB_IP_CLIENTE=cf-connecting-ip`.
- `exportar-fotos` desplegada y cotejada; no se redesplegó. Sin clave, rechaza peticiones y no entrega datos.
- `gsb_copias`: NOLOGIN, sin lectura de tablas, tres funciones de exportación; clave pública sin establecer.
- Incidencias, fotografías, contactos y archivos: 0 en esa comprobación, después de la limpieza GSB-196.
  Las menciones a `GSB-2026-000001` a `000004` son históricas: no recrearlas para validar SQL.
- SMTP propio desactivado; una administración con TOTP. P-31/P-32 siguen pendientes.
- Copias P-41 y nuevas purgas P-44/P-45 **sin activar**. El cron técnico preexistente sigue intacto.
- GSB-215 prepara cambios en una rama: no ejecuta SQL, despliegues ni activaciones de producción.

## Continuidad preparada (GSB-215/216)

| Pendiente           | Resultado de preparación                                                                                                                                                                                                | Bloqueo para producción                                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P-41 / P-47         | Modo de ensayo manual con calendario bloqueado; restauración protegida frente a destinos existentes/remotos y guía `restauracion-operativa.md`; cuotas oficiales y medición del repositorio en `copias-de-seguridad.md` | Clave y custodia VXG, decisión contractual GitHub, cuota global y presupuesto acreditados, credencial/secretos privados, primera copia y restauración reales |
| SQL 11/14 y 12/15   | Generadores y archivos revisados: compatibilidad sin datos ficticios; validación de marcas MD5; pruebas locales                                                                                                         | Revisión/fusión de la PR; identidad externa antes de ejecutar. 12/15 no autorizados; no repetir 10/13                                                        |
| P-29/P-31/P-32      | Procedimiento SMTP, segunda administración y sesión Android agrupada                                                                                                                                                    | Persona/rol, firma/RAT, acceso privado al correo y al panel; TOTP individual                                                                                 |
| P-13/P-25/P-44/P-45 | Secuencia segura, sin exponer Vault ni aprobar plazos indiscriminadamente                                                                                                                                               | Copia/restauración previa, carrera foto/reapertura resuelta, canal privado de secretos y autorización final de borrados                                      |

Detalle y orden: [`activaciones-pendientes.md`](activaciones-pendientes.md). No se declara resuelto lo que solo está preparado.

## Prioridades (GSB-197)

Esta lista ordena los pendientes **abiertos**. El detalle de cada uno está en su ficha, más abajo. El orden es una
propuesta técnica: la dirección decide qué se autoriza y cuándo. Casi todos requieren una decisión de VXG o una
intervención en Supabase, que corresponde a la segunda sesión (GSB-168).

### A. Imprescindibles

Afectan a la continuidad, la seguridad o el cumplimiento del servicio, que ya recibe comunicaciones reales.

| Orden | Pendientes                             | Motivo                                                                                                                                                                                                                                                                                                                                                                                           | Quién                                 |
| ----- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| 1     | **P-31**, P-40, P-32 y la SMTP de P-29 | Solo hay **una cuenta de administración**: si se pierde la contraseña, el TOTP o el correo, nadie puede moderar. Para el segundo administrador hace falta antes P-40 (que no puedan revocarse los dos a la vez) y un SMTP propio (invitaciones). **P-40 aplicado y verificado (GSB-212); SMTP configurado (GSB-219) y puerto 465 verificado desde Supabase (GSB-225); falta la segunda cuenta**. | VXG (persona) · desarrollo · Supabase |
| 2     | **P-41** (y P-47)                      | **No hay copias de seguridad** de los datos reales. La propuesta D está desarrollada y su SQL aplicado (GSB-164), pero falta la activación.                                                                                                                                                                                                                                                      | VXG (clave y custodia) · Supabase     |
| 3     | **P-23**, P-27 y P-15                  | Con la recepción abierta, una cabecera de cliente falseable permitiría agotar el límite global de 300 envíos/hora y bloquear la recepción. P-27 corregido y desplegado (GSB-212); pendiente Turnstile con las pruebas de accesibilidad.                                                                                                                                                          | Supabase (P-27) · desarrollo (P-23)   |
| 4     | **P-25**, P-13, P-44 y P-45            | VXG aprobó los plazos de forma interna (VXG-GSB-001), pero siguen marcados como provisionales y las purgas no están activas: contactos y fotos rechazadas se guardan sin plazo efectivo. Falta autorizar, desplegar `purgar-archivos` e instalar pg_net.                                                                                                                                         | Dirección · Supabase                  |
| 5     | **P-42** (lo que queda) y P-17         | Hay que acreditar que la recepción abierta está respaldada:<br>• firmas del compromiso individual;<br>• entidad y versión del DPA de Supabase;<br>• constancia del RAT;<br>• una persona concreta responsable de las brechas (el compromiso solo remite a Secretaría General).                                                                                                                   | VXG                                   |
| 6     | **P-02** (muestra con TalkBack)        | Hay que probar el formulario «Comunicar un problema» con TalkBack en Android, porque es el uso real del público destinatario. No sustituye a la auditoría completa (P-09).                                                                                                                                                                                                                       | Persona titular o equipo              |

### B. Mejoras posteriores

No bloquean el servicio. Se ordenan de mayor a menor utilidad.

| Orden | Pendientes              | Contenido                                                                                                                             |
| ----- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | P-09, P-03, P-20 y P-02 | Auditoría manual WCAG 2.2 AA completa, zoom al 400 % y lectores de pantalla (F6). Requisito para declarar cualquier conformidad.      |
| 2     | P-29 (plantillas)       | Plantillas con `token_hash` hechas en el código (GSB-219, `supabase/plantillas-correo/`); falta aplicarlas en Auth (Claude Supabase). |
| 3     | P-38 y P-37             | Seguimiento de las publicadas en el panel (F4) y restauración de fotos al reabrir. Requieren migración, SQL manual y autorización.    |
| 4     | P-11 y P-48             | Polígono oficial del término municipal (ahora es un rectángulo), cobertura de portales y regeneración del callejero.                  |
| 5     | ~~P-49~~                | Hecho en la PR de GSB-199.                                                                                                            |
| 6     | P-19                    | Privacidad de las teselas de OpenStreetMap (decisión de VXG).                                                                         |
| 7     | P-14                    | Batería de RLS contra Supabase real, sin datos reales (P-01, P-21 y P-04 resueltos en GSB-223/224).                                   |
| 8     | P-06, P-07, P-18 y P-08 | Marca (colores, favicon, logotipo vectorial) y licencia del repositorio (P-10 resuelto en GSB-223).                                   |

### Cerrados o resueltos

Pendientes ya cerrados o resueltos, citados aquí para no repetirlos:

- **Cerrados:** P-27 (cabecera), P-40, P-24, P-26, P-28, P-30, P-33 (recepción y rechazo), P-34, P-35, P-36, P-39, P-43 y P-46.
- **Resueltos:** P-01, P-21 y P-10 (GSB-223), P-04 (GSB-224), P-05 (de forma provisional), P-12 y P-22 (GSB-197), P-16 en cuanto a las fotos (GSB-197) y P-48 en cuanto a la publicación.

| ID   | Pendiente                                                                                                                                                                                                 | Tipo                  | Fase prevista                |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------- |
| P-01 | Pruebas e2e en **Firefox** y **WebKit** (ahora solo Chromium)                                                                                                                                             | Pruebas               | F2 o antes                   |
| P-02 | Pruebas manuales con lectores de pantalla: NVDA + Firefox, VoiceOver (macOS e iOS) y **TalkBack en Android**                                                                                              | Accesibilidad         | F6 (y muestreo en cada fase) |
| P-03 | Zoom al **400 %** y espaciado de texto (WCAG 1.4.10 / 1.4.12) comprobados a mano                                                                                                                          | Accesibilidad         | F6                           |
| P-04 | **Lighthouse CI**                                                                                                                                                                                         | Pruebas               | Por decidir                  |
| P-05 | ~~Incorporación del logotipo oficial de VXG~~ **Resuelto provisionalmente en F2** con el JPG oficial (GSB-010). Queda la versión vectorial (P-18)                                                         | Marca                 | F2                           |
| P-06 | **Colores corporativos definitivos.** En F2 se usa una paleta **aproximada** derivada del logotipo (ADR-0016). Si VXG facilita códigos oficiales, hay que sustituirlos y repetir las pruebas de contraste | Marca, depende de VXG | Cuando se reciba             |
| P-07 | **Favicon:** simplificado y creado en F2 (autorizado en GSB-010). Pendiente de validación por VXG                                                                                                         | Marca                 | F2                           |
| P-08 | Licencia del repositorio (ahora `UNLICENSED` en `package.json`)                                                                                                                                           | Decisión de VXG       | Antes del lanzamiento        |
| P-09 | Auditoría manual WCAG 2.2 AA completa                                                                                                                                                                     | Accesibilidad         | F6                           |
| P-10 | Actualizar `actions/configure-pages` (v5 usa Node 20, obsoleto; GitHub lo fuerza a Node 24) cuando exista una versión mayor compatible                                                                    | Mantenimiento         | Cuando esté disponible       |

## Pendientes añadidos en la F1

| ID   | Pendiente                                                                                                                                                                                          | Tipo                                 | Fase prevista         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------- |
| P-11 | Sustituir el rectángulo provisional de `limites_municipio` por el **polígono oficial** del término municipal (RF-02)                                                                               | Datos                                | F2–F6                 |
| P-12 | ~~Crear el proyecto real de Supabase~~ **Resuelto (GSB-016, GSB-068; anotado en GSB-197):** proyecto `gfijpxokvfbekuqxyjgm` creado y TOTP operativo. El segundo administrador sigue abierto (P-31) | Acción humana, requiere autorización | Cuando se autorice    |
| P-13 | **Aprobación por VXG de los plazos de conservación** (contactos 365 días, fotos rechazadas 30 días; provisionales)                                                                                 | Decisión de VXG                      | Antes del lanzamiento |
| P-14 | Repetir una batería mínima de pruebas de RLS **contra Supabase real** (sin datos reales)                                                                                                           | Pruebas                              | Tras P-12             |
| P-15 | Límite por cliente basado en `X-Forwarded-For` falseable: añadir **Turnstile** (tras las pruebas de accesibilidad) y valorar límites en la Edge Function                                           | Seguridad                            | F3                    |
| P-16 | Edge Functions. **Resuelto (GSB-197)** el registro de incidencias y la **eliminación de EXIF/GPS** (en el navegador y en `enviar-incidencia`). El purgado sigue sin activar (P-44)                 | Desarrollo                           | F3–F4                 |
| P-17 | Designar a la persona responsable de la respuesta ante incidentes y de la notificación RGPD                                                                                                        | Decisión de VXG                      | Antes del lanzamiento |

## Pendientes añadidos en la F2

| ID   | Pendiente                                                                                                                                                                                                                                                                | Tipo                        | Fase prevista    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | ---------------- |
| P-18 | Versión **vectorial (SVG)**, PNG transparente y variante horizontal del logotipo, si VXG las tiene                                                                                                                                                                       | Marca, depende de VXG       | Cuando se reciba |
| P-19 | **Privacidad del mapa:** las teselas de OpenStreetMap envían la IP del visitante a la OSM Foundation. Decidir con VXG si basta con informar (como ahora) o si hay que cargar el mapa tras una acción, y revisar la política de uso de teselas de OSM si crece el tráfico | Privacidad, decisión de VXG | F5               |
| P-20 | Pruebas manuales del mapa con lectores de pantalla (NVDA, VoiceOver, **TalkBack**) y con zoom al 400 % (forma parte de P-02 y P-03)                                                                                                                                      | Accesibilidad               | F6               |
| P-21 | Pruebas e2e del mapa en **Firefox** y **WebKit** (forma parte de P-01)                                                                                                                                                                                                   | Pruebas                     | Antes de F6      |
| P-22 | ~~Conectar la web a Supabase real~~ **Resuelto (anotado en GSB-197):** la web publicada lee el mapa y envía las comunicaciones al proyecto real (GSB-062, GSB-178)                                                                                                       | Acción humana               | Tras P-12        |

## Lanzamiento F3 (GSB-012-URG)

- **P-23** Añadir Cloudflare Turnstile al formulario de comunicación (ADR-0018).
- **P-24** ~~Programar `gsb.purgar_datos_caducados()`~~ **Resuelto en producción.** La tarea
  `gsb-purga-diaria` (03:17 UTC) está activa: comprobación 4 de
  `supabase/manual/06-verificacion-solo-lectura.sql` correcta (GSB-060).
- **P-25** Datos legales: responsable VXG y correo secretariageneralvxg@gmail.com (GSB-023).
  **Plazos de conservación PROVISIONALES** (GSB-046): contactos 365 días y fotos rechazadas 30 días,
  con `aprobado_por_vxg = false`. La aprobación por VXG no está acreditada: no se marcan como
  aprobados ni se cambian sin confirmación expresa de la dirección. Mientras no se aprueben, la
  purga diaria no borra contactos ni fotografías rechazadas (ADR-0014). **GSB-089:** el formulario
  decía que el correo «se borrará a los 365 días», lo que no es cierto mientras no haya aprobación.
  Los textos públicos (formulario, privacidad) dicen ahora que los plazos son provisionales y que
  el borrado automático **aún no está activo**, y cómo pedir la supresión por correo. No se activa
  la purga ni se aprueban plazos. Datos que solo VXG puede dar: lista en la página de privacidad y
  el aviso legal, marcados como «pendiente de confirmar por VXG».
- **P-26** ~~Aplicar en producción el rol de administración y las funciones reforzadas~~
  **Resuelto.** El estado que exige `05-intervencion-unica.sql` v4 está verificado con 06 = 8/8
  (GSB-060), y el acceso efectivo con rol `administrador` se confirmó en producción el 05/12/2026
  (GSB-068). No consta la fecha de ejecución de 05 ni si el historial de migraciones remoto lista
  `20261203130000` (NO VERIFICADO; no afecta al funcionamiento).
- **P-27** **Corregido y desplegado (GSB-212, 09/12/2026).** `enviar-incidencia` v7 coincide con el código
  autorizado de la PR #26; `GSB_IP_CLIENTE=cf-connecting-ip`. Recepción abierta; no repetir despliegue.
  Turnstile y sus pruebas de accesibilidad siguen pendientes (P-23/P-15).
- **P-28** **Cerrada (GSB-106):** longitud mínima de 12 caracteres verificada en producción por la
  persona titular. Historial: ~~Subir la longitud mínima de contraseña de 6 a 12 en Supabase (acción humana, ver
  `docs/configuracion-auth-supabase.md`). La web ya exige 12 desde GSB-065. **NO VERIFICABLE**
  (Work, GSB-083): el panel no muestra el valor efectivo del servidor. Mitigación vigente: la web
  exige 12 caracteres en la activación y la recuperación. Solución preparada en
  `docs/autenticacion-pendientes.md`; requiere decisión expresa.
- **P-29** (GSB-065) Ajustes manuales de Supabase Auth. **Revisado por Work (GSB-083):**
  - URL de redirección exacta `/gestion/activar/`: **confirmada**;
  - TOTP activado, límite AAL1 de 15 min y registro público desactivado: **confirmados**;
  - plantillas «Invite user» y «Reset password»: **siguen las predeterminadas** (`ConfirmationURL`,
    sin `token_hash`). Funcionan (redirección desde la portada), pero los analizadores de correo
    pueden consumir el enlace de un solo uso;
  - SMTP personalizado **desactivado**: el correo predeterminado de Supabase solo llega a miembros
    de la organización y tiene un límite bajo (afecta a P-31);
  - «Secure password change» y «Require current password» **desactivados**.
    Soluciones preparadas, sin aplicar, en `docs/autenticacion-pendientes.md`.
- **P-30** ~~Confirmación antes de publicar~~ **Implementado y publicado (PR #8, fusionada por GSB-075; despliegue `6e809c7` verificado).**
  «Publicar» y «Publicar sin fotografías» abren un paso de confirmación en el que hay que escribir
  el código de la incidencia; «Cancelar» no envía nada. Pruebas e2e en `tests/e2e/gestion.spec.ts`.
- **P-31** (GSB-068) **Segundo administrador** (docs/seguridad.md §3). Con una sola cuenta, perder
  el TOTP o el acceso al correo bloquea la moderación. Bloqueo añadido (GSB-083): sin SMTP
  personalizado, la invitación solo llega si la persona es miembro de la organización de Supabase.
  Solución preparada (GSB-095): sección «Equipo» del panel con `api.asignar_rol` y `api.revocar_rol`,
  ya existentes. Procedimiento en `docs/autenticacion-pendientes.md` §5.3. **Retirada de la
  interfaz en la puesta en servicio (GSB-106/107)** hasta resolver P-40. **Recuperada en el código
  (GSB-199)**, detrás del interruptor `GSB_EQUIPO` (`src/config/gestion.ts`): no se publica sin la
  variable. Orden de activación: SQL 17 → variable → SMTP → invitación → rol
  (`docs/autenticacion-pendientes.md` §5.3).
- **P-32** (GSB-068) **Plan de recuperación del segundo factor.** Supabase no ofrece códigos de
  recuperación: si se pierde el TOTP, la única salida es eliminar el factor desde el panel de
  Supabase, con autorización expresa. **Copia de seguridad cifrada de KeePassXC guardada y
  apertura comprobada** (declaración de la persona titular, GSB-075; no verificable desde aquí).
  Queda como recomendación separar el TOTP de la contraseña.
- **Rechazo de las incidencias técnicas** (GSB-073): hecho por Work el 05/12/2026.
  `GSB-2026-000001` está verificada desde fuera como «rechazada»; `000002` consta por la evidencia
  de Work.
- **P-33** (GSB-068) ~~Prueba real de extremo a extremo~~ **Cerrada por GSB-083 solo para el
  recorrido envío → recepción → moderación → rechazo → seguimiento.**
  1. Envío desde la web publicada el 05/12/2026: VERIFICADO, recibo `GSB-2026-000003`
     («PRUEBA P-33 - NO PUBLICAR»), con 1 de 1 fotografía y sin errores.
  2. Recepción: VERIFICADA (seguimiento «pendiente_revision»; 0 públicas; `fotos-publicas` vacío).
  3. Moderación: **Work** la realizó en el panel. Rechazo registrado el 05/12/2026 a las
     13:55:42 UTC, con la foto rechazada y el comentario registrado (confirmado por Work).
  4. Seguimiento final: VERIFICADO desde fuera (14:03 UTC): «rechazada». Work confirma bandeja
     vacía, 0 incidencias publicadas y 0 archivos en `fotos-publicas`.
     **No cubre** la publicación ni la retirada: la publicación no se prueba con datos ficticios y
     el borrado real de archivos queda para P-36.
- **P-34** ~~Fotos pendientes sin moderar en incidencias rechazadas~~ **Corregido (GSB-073).** Panel
  publicado (PR #8); la capa de base de datos está pendiente de aplicar en producción (P-35). Doble protección:
  1. Panel: «Rechazar» la incidencia rechaza antes sus fotos pendientes (motivo «Incidencia
     rechazada: …») y retira del almacenamiento público las fotos ya aprobadas.
  2. Base de datos (migración `20261205100000`): un disparador rechaza las fotos pendientes o
     aprobadas al pasar la incidencia a «rechazada» o «duplicada», y la migración **regulariza** los
     casos anteriores (p. ej. las fotos de GSB-2026-000001 y 000002), con auditoría por foto.
- **P-35** ~~Aplicar en producción la migración `20261205100000`~~ **Cerrada (GSB-094, GSB-098).**
  Work aplicó `supabase/manual/07-p34-y-retirada.sql` v3 según `docs/procedimiento-sql-07.md`:
  08 antes `NO APLICADA`; 07 20/20 OK e «INTERVENCIÓN COMPLETADA»; 08 después `APLICADA`
  (fila 10 OK, fila 13 0 / 0). **No volver a ejecutar 07.** Comprobado desde fuera (GSB-099):
  `api.retirar_publicacion` existe y deniega a anónimos (42501).
- **P-36** ~~Borrado real de archivos de `fotos-publicas`~~ **Cerrada (GSB-102, GSB-103).**
  Verificada antes en local con el servidor real de Supabase Storage (GSB-078). Prueba controlada
  en producción con **GSB-2026-000004** «PRUEBA P-36 - NO PUBLICAR» (05/12/2026). Nunca se publicó.
  1. Claude: envío desde la web publicada, con 1 de 1 foto sintética (rectángulo de color, sin
     personas ni datos). Seguimiento «Recibida, pendiente de revisión»; 0 públicas.
  2. Work: aprobó solo la foto, y 08 dio en la fila 13 1 / 0. Después rechazó la incidencia, y 08
     dio en la fila 13 0 / 0, fila 10 OK y fila 99 `APLICADA`. Bandeja vacía; «Publicadas» sin
     errores (GSB-101).
  3. Claude, desde fuera (GSB-103), verificó:
     - la URL pública de la foto da `Object not found` / `NoSuchKey` (HTTP 400 con
       `statusCode` 404, como responde Supabase Storage);
     - el seguimiento con el código privado da «No publicada» y «¿Aparece en el mapa? No», con el
       código solo en el cuerpo del POST;
     - `incidencias_publicas` devuelve `[]` y la ficha de GSB-2026-000004, `null`.
- **P-37** (GSB-073) ~~Fotos rechazadas al reabrir~~ **Implementado en código (GSB-089), NO aplicado
  en producción.** Migración `20261205120000_reapertura_fotos.sql`:
  - marca aparte (`gsb.fotos_rechazo_cierre`) para las fotos rechazadas por el disparador de cierre;
  - al reabrir (`rechazada → pendiente_revision`), vuelven a «pendiente» solo si nadie las ha
    moderado después, su archivo sigue en cuarentena y no queda copia pública;
  - nunca restaura las rechazadas a mano; deja auditoría por foto;
  - no modifica ningún objeto de 20261205100000 (07 sigue verificando lo mismo).
    10 pruebas en `tests/db/reapertura-fotos.test.ts`. **Limitación:** las fotos pendientes que el
    panel rechaza antes de rechazar la incidencia (paso de P-34 en el cliente) cuentan como
    rechazos manuales y no se restauran; se resolvería quitando ese paso del panel cuando 07 esté
    aplicada. Mejora posterior al lanzamiento: requiere su propio SQL manual y autorización.
- **P-38** (GSB-089, F4) Seguimiento de publicadas en el panel (cambiar estado, actuaciones,
  comprobaciones, contacto auditado). Limitaciones, mejoras posteriores:
  - no hay RPC para **leer** comprobaciones y actuaciones: «solucionada» solo se ofrece tras
    registrar una comprobación «resuelta» en la misma sesión (la base de datos es la barrera real);
  - no se ofrece «duplicada» (falta elegir la incidencia original);
  - no hay forma de subir fotos «después»: el método «fotografía después» queda desactivado;
  - la base de datos no limita la fecha de las actuaciones (decisión de VXG).
- **P-39** (GSB-095, D2) ~~Página de seguimiento~~ **Implementada:** `/seguimiento/` («Consultar mi
  incidencia»), con `api.consultar_seguimiento`, ya existente (sin SQL nuevo).
  - El código privado solo viaja en el cuerpo de una petición POST. No se guarda en la URL, el
    almacenamiento, las cookies ni la analítica, y se borra del campo tras consultar.
  - El campo no tiene `name`; se valida el formato antes de enviar.
  - La respuesta se valida y solo se conservan cinco campos, sin datos personales.
  - Mensajes genéricos; límite del servidor (GS429) y pausa local tras 3 fallos.
  - Enlazada desde el menú, el recibo del envío, El proyecto, Cómo participar y Privacidad.
  - 18 pruebas unitarias y 11 e2e, en escritorio y móvil, con axe, 390/320 px y privacidad.
- **P-40** **Aplicado y verificado (GSB-212).** Migración `20261209100000_serializar_roles.sql`,
  SQL 17 ejecutado una vez con seis filas OK y SQL 18 APLICADA. ACL, MFA, roles y datos intactos.
  No repetir SQL 17. «Equipo» no se ha activado; SMTP y segunda administración siguen pendientes.

- **P-41** (GSB-106) **Activar las copias de seguridad cifradas** (`docs/copias-de-seguridad.md`).
  El flujo y el script están listos y verificados en local. Work ha creado el entorno
  `copias-seguridad`, restringido a `main`. **Revisado en GSB-124:**
  - secretos solo en los pasos que los usan (`npm ci --ignore-scripts`, sin credenciales de `checkout`);
  - errores sin datos personales (`sanear`);
  - una copia sin todas las fotos termina en rojo, aunque se conserva el archivo cifrado;
  - SHA-256 del archivo cifrado y de cada archivo, y verificación de integridad de GnuPG;
  - copia de los dos buckets (cuarentena y públicas) con claves S3;
  - recuperación de cuentas sin exportar TOTP;
  - rol de solo lectura `gsb_copias` (migración `20261207100000`), que evita usar o restablecer la
    contraseña de la base de datos.

  **Suspendida (GSB-131):**
  - Work comprobó (GSB-129) que las claves S3 son globales (escriben y borran saltándose RLS) y que
    el ejecutor de GitHub trata los datos en claro;
  - no se crean claves S3 ni se añaden secretos;
  - propuesta: **cifrado en origen con clave pública** (`docs/copias-de-seguridad.md`), pendiente
    de autorización.

  **Propuesta D desarrollada (GSB-139), SIN ACTIVAR:**
  - migración `20261208100000`: `gsb_copias` deja de leer y solo exporta texto cifrado;
  - función `exportar-fotos`, sin claves S3;
  - script `crear`/`verificar`/`restaurar` y flujo sin secretos en la verificación;
  - copias incompletas rechazadas;
  - ADR-0022.

  **GSB-148:** corregido el inspector estructural, que aceptaba bloques falsos (regresión
  incluida); cuatro niveles de comprobación separados (resúmenes, estructura, descifrado y
  restauración); protecciones contra la activación del sistema anterior; **SQL manual 13/14/15**
  de `20261208100000` y consulta 16 de consistencia (`docs/procedimiento-sql-13.md`); SQL 10/11/12
  distinguen el estado posterior al cifrado; instrucciones completas de activación.

  **GSB-164 (segunda sesión de Claude, conectada a Supabase por MCP):** SQL 10 aplicado y verificado
  (28/28) y SQL 13 aplicado y verificado (23/23); datos existentes intactos; copias y purgas nuevas
  sin activar.

  **GSB-212/216:** `exportar-fotos` ya está desplegada; no se repite. Restauración protegida y procedimiento
  nuevo en `restauracion-operativa.md`. Cuota del repositorio no acredita cuota libre de toda la cuenta.

  Para activar falta:
  - autorización;
  - clave de VXG con custodia independiente;
  - secretos y credencial mediante canal privado (función ya desplegada y cotejada en GSB-212);
  - actualizar Privacidad;
  - decisión de VXG sobre GitHub (P-47).

  `gsb_copias` existe sin poder iniciar sesión y sin lectura de tablas (SQL 13).

- **P-42** (GSB-106) **Bases jurídicas: aprobadas por VXG el 06/12/2026 (VXG-GSB-001,
  `docs/acuerdos-vxg/VXG-GSB-001.md`).** Es una aprobación interna de VXG, no una validación
  jurídica externa (la revisión de Consulpyme/SoftwareLOPD no consta).
  - **Aprobado también:** buzón de Secretaría General, compromiso obligatorio, prohibición de uso
    político, incorporación al RAT y plazos (sin activar purgas).
  - **Pendiente para abrir:** firmas del compromiso individual, entidad y versión del DPA de
    Supabase, constancia de la incorporación al RAT y autorización expresa de apertura.

  Antes: la recepción estaba cerrada hasta que VXG confirmara las bases de gestión y publicación y
  de prevención de abusos. Se abre rellenando
  `baseJuridicaGestion` y `baseJuridicaAbusos` en `src/config/legal.ts`.
  **Preparada (GSB-116, GSB-118):**
  - ponderación;
  - compromiso del equipo;
  - ficha del Registro de Actividades;
  - cierre en el servidor (`GSB_RECEPCION`);
  - PR de apertura.

  Secuencia en `docs/requisitos-lanzamiento.md`.

- **P-43** (GSB-106) **Dominio propio `barreras.vecinosporguadarrama.es`**. Preparado, no activado
  (`docs/dominio-propio.md`). La activación requiere autorización:
  - DNS en SiteGround: CNAME y TXT de verificación;
  - `GSB_ORIGENES` y las URL de redirección de Supabase;
  - la variable `GSB_BASE_PATH = /`;
  - el dominio en _Settings → Pages_.
    **Activado y definitivo (GSB-115).**
- **P-44** (GSB-118) **Borrado de los archivos de fotos rechazadas.** **Resuelto en el código
  (GSB-124):** la purga SQL ya no borra la fila; la función `purgar-archivos` borra el archivo y
  después la fila. **Sin activar** (requiere aprobar el plazo, desplegar la función y programarla,
  con autorización: `docs/conservacion-y-purgas.md`). Hasta entonces, borrado a mano a petición.
- **P-45** (GSB-118) **Conservación de incidencias no publicadas y de la auditoría.** **Resuelto en
  el código (GSB-124, migración `20261207100000`):** la purga borra las incidencias rechazadas o
  duplicadas caducadas, con su historial, y la auditoría caducada; el historial y la auditoría solo
  admiten borrar filas dentro de la purga. Plazos propuestos: 365 días y 3 años, **sin aprobar**.
  Nada se borra hasta que VXG los apruebe.
- **P-46** (GSB-124) ~~Comprobar si la purga diaria (pg_cron) está activa en producción~~
  **Cerrada (GSB-148).** Work confirmó la tarea `gsb-purga-diaria` activa a las 03:17 UTC
  (PostgreSQL 17.12; pg_cron y Vault instalados; **pg_net no instalado**). Borra a diario las
  huellas de envíos (1 día) y los intentos de seguimiento (7 días); contactos y fotos rechazadas
  siguen sin borrarse hasta activar los plazos. Privacidad, corregida en GSB-148. pg_net hará
  falta para programar `purgar-archivos` desde pg_cron (activación de purgas, autorización aparte).
- **P-47** (GSB-124) **Cuenta de GitHub personal.** El repositorio y las copias están en la cuenta
  `mundobar66`, no en una de VXG, y el DPA de GitHub no menciona las cuentas gratuitas. Decisión
  de VXG (RAT §2).
- **P-48** (GSB-182) **Callejero y selección de la ubicación.** **Publicado:** PR #24, fusionada y desplegada con
  la autorización de GSB-184 y verificada en producción en GSB-185 (ADR-0023, `docs/callejero.md`). Mejoras sin hacer:
  - límite por polígono exacto del término municipal; ahora es un rectángulo;
  - contrastar la cobertura de portales con OpenStreetMap o con el Catastro cuando sean accesibles;
  - regenerar el archivo cuando cambie el callejero oficial.

  **No requiere ningún cambio en Supabase.**

- **P-49** (GSB-186) ~~Texto «a menos de 5 m»~~ **Hecho en la PR de GSB-199:** `textoDistancia()` dice «a menos de 5 m»
  por debajo de 5 m; con prueba unitaria y e2e.

- **GSB-204 (copias):**
  - **Privacidad preparada:** el texto es condicional con `copiasCifradasDesde`; hoy dice «por ahora no se hacen».
  - **Activación expresa:** el flujo exige `GSB_COPIAS = activadas`, la configuración completa y Privacidad
    actualizada. Si no, termina en rojo.
  - **Utilidad de Windows:** `scripts/windows/copias-vxg.ps1` (generar, comprobar-clave, verificar).
  - **Comparación de la función desplegada:** `scripts/comparar-funcion-desplegada.mjs`; la versión 5 de
    `enviar-incidencia` debe coincidir con `499d446`. **NO VERIFICADO**: lo comprueba la segunda sesión.
  - **Cuotas:** no verificadas por falta de acceso a la documentación oficial (`docs/copias-de-seguridad.md`).
- **Aviso GSB-199 (SQL 11 y 14):** sus consultas de estado identifican el proyecto por `GSB-2026-000001` y
  `000002`. Si GSB-196 las eliminó, dirán que la base no coincide. **NO VERIFICADO.** La segunda sesión lo
  comprueba antes de volver a usarlas; 17/18/19 no dependen de incidencias.

- **GSB-121** (Work, resultados contractuales): no recibido como tal. Sus resultados llegaron en
  **GSB-129** y están incorporados al RAT:
  - el DPA de Supabase está incorporado a sus condiciones de servicio; faltan la entidad contractual
    y la versión;
  - el DPA de GitHub no está acreditado para la cuenta personal.
- **GSB-071 y GSB-072**: no se han recibido (no constan en el repositorio, PR ni incidencias).
  Pendiente de que la dirección facilite su contenido.
