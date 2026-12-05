# Pendientes registrados

Fuente: GSB-004, GSB-008 y GSB-010 (03/12/2026). Hasta que todos estén resueltos y se complete la auditoría, **no se
declara conformidad con WCAG 2.2 AA**.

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

| ID   | Pendiente                                                                                                                                                      | Tipo                                 | Fase prevista         |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------------- |
| P-11 | Sustituir el rectángulo provisional de `limites_municipio` por el **polígono oficial** del término municipal (RF-02)                                           | Datos                                | F2–F6                 |
| P-12 | **Crear el proyecto real de Supabase** (plan gratuito, región UE), exponer el esquema `api`, activar MFA TOTP y dar de alta a los dos primeros administradores | Acción humana, requiere autorización | Cuando se autorice    |
| P-13 | **Aprobación por VXG de los plazos de conservación** (contactos 365 días, fotos rechazadas 30 días; provisionales)                                             | Decisión de VXG                      | Antes del lanzamiento |
| P-14 | Repetir una batería mínima de pruebas de RLS **contra Supabase real** (sin datos reales)                                                                       | Pruebas                              | Tras P-12             |
| P-15 | Límite por cliente basado en `X-Forwarded-For` falseable: añadir **Turnstile** (tras las pruebas de accesibilidad) y valorar límites en la Edge Function       | Seguridad                            | F3                    |
| P-16 | Edge Functions: registro de incidencias, URL firmadas de subida, **recodificación de fotos** (eliminar EXIF/GPS) y purgado programado                          | Desarrollo                           | F3–F4                 |
| P-17 | Designar a la persona responsable de la respuesta ante incidentes y de la notificación RGPD                                                                    | Decisión de VXG                      | Antes del lanzamiento |

## Pendientes añadidos en la F2

| ID   | Pendiente                                                                                                                                                                                                                                                                | Tipo                        | Fase prevista    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | ---------------- |
| P-18 | Versión **vectorial (SVG)**, PNG transparente y variante horizontal del logotipo, si VXG las tiene                                                                                                                                                                       | Marca, depende de VXG       | Cuando se reciba |
| P-19 | **Privacidad del mapa:** las teselas de OpenStreetMap envían la IP del visitante a la OSM Foundation. Decidir con VXG si basta con informar (como ahora) o si hay que cargar el mapa tras una acción, y revisar la política de uso de teselas de OSM si crece el tráfico | Privacidad, decisión de VXG | F5               |
| P-20 | Pruebas manuales del mapa con lectores de pantalla (NVDA, VoiceOver, **TalkBack**) y con zoom al 400 % (forma parte de P-02 y P-03)                                                                                                                                      | Accesibilidad               | F6               |
| P-21 | Pruebas e2e del mapa en **Firefox** y **WebKit** (forma parte de P-01)                                                                                                                                                                                                   | Pruebas                     | Antes de F6      |
| P-22 | Conectar la web a Supabase real (`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en las variables de GitHub Actions) cuando exista el proyecto (P-12)                                                                                                       | Acción humana               | Tras P-12        |

## Lanzamiento F3 (GSB-012-URG)

- **P-23** Añadir Cloudflare Turnstile al formulario de comunicación (ADR-0018).
- **P-24** ~~Programar `gsb.purgar_datos_caducados()`~~ **Resuelto en producción.** La tarea
  `gsb-purga-diaria` (03:17 UTC) está activa: comprobación 4 de
  `supabase/manual/06-verificacion-solo-lectura.sql` correcta (GSB-060).
- **P-25** Datos legales: responsable VXG y correo secretariageneralvxg@gmail.com (GSB-023).
  **Plazos de conservación PROVISIONALES** (GSB-046): contactos 365 días y fotos rechazadas 30 días,
  con `aprobado_por_vxg = false`. La aprobación por VXG no está acreditada: no se marcan como
  aprobados ni se cambian sin confirmación expresa de la dirección. Mientras no se aprueben, la
  purga diaria no borra contactos ni fotografías rechazadas (ADR-0014).
- **P-26** ~~Aplicar en producción el rol de administración y las funciones reforzadas~~
  **Resuelto.** El estado que exige `05-intervencion-unica.sql` v4 está verificado con 06 = 8/8
  (GSB-060), y el acceso efectivo con rol `administrador` se confirmó en producción el 05/12/2026
  (GSB-068). No consta la fecha de ejecución de 05 ni si el historial de migraciones remoto lista
  `20261203130000` (NO VERIFICADO; no afecta al funcionamiento).
- **P-27** Comprobar en producción qué cabecera identifica al cliente (`cf-connecting-ip` o
  `x-forwarded-for`). Hasta tener Turnstile (P-23), un atacante podría agotar el límite global de
  300 envíos/hora si la cabecera usada se pudiera falsear.
- **P-28** Subir la longitud mínima de contraseña de 6 a 12 en Supabase (acción humana, ver
  `docs/configuracion-auth-supabase.md`). La web ya exige 12 desde GSB-065. **NO VERIFICADO en el
  servidor**: los ajustes públicos de Auth no muestran este valor. Work debe confirmarlo en el panel.
- **P-29** (GSB-065) Ajustes manuales de Supabase Auth: URL de redirección `/gestion/activar/` y
  plantillas «Invite user» y «Reset password» con `token_hash`
  (`docs/configuracion-auth-supabase.md`). **Funcionalmente resuelto (GSB-068):** recuperación,
  contraseña, alta de TOTP (renovada por recarga tras exponerse la clave sin verificar, GSB-067) y
  acceso de administración verificados visualmente en producción el 05/12/2026. **Queda por
  confirmar** que las plantillas usan `token_hash` y que la URL de redirección está en la lista
  permitida. Sin ellas también funciona (lo cubre la redirección desde la portada), pero los
  analizadores de correo podrían consumir los enlaces.
- **P-30** ~~Confirmación antes de publicar~~ **Implementado y publicado (PR #8, fusionada por GSB-075; despliegue `6e809c7` verificado).**
  «Publicar» y «Publicar sin fotografías» abren un paso de confirmación en el que hay que escribir
  el código de la incidencia; «Cancelar» no envía nada. Pruebas e2e en `tests/e2e/gestion.spec.ts`.
- **P-31** (GSB-068) **Segundo administrador** (docs/seguridad.md §3). Con una sola cuenta, perder
  el TOTP o el acceso al correo bloquea la moderación.
- **P-32** (GSB-068) **Plan de recuperación del segundo factor.** Supabase no ofrece códigos de
  recuperación: si se pierde el TOTP, la única salida es eliminar el factor desde el panel de
  Supabase, con autorización expresa. **Copia de seguridad cifrada de KeePassXC guardada y
  apertura comprobada** (declaración de la persona titular, GSB-075; no verificable desde aquí).
  Queda como recomendación separar el TOTP de la contraseña.
- **Rechazo de las incidencias técnicas** (GSB-073): hecho por Work el 05/12/2026.
  `GSB-2026-000001` está verificada desde fuera como «rechazada»; `000002` consta por la evidencia
  de Work.
- **P-33** (GSB-068) **Prueba real de extremo a extremo** antes de declarar operativa la
  plataforma: envío desde la web → recepción → moderación → publicación o rechazo → seguimiento.
  Requiere autorización y datos de prueba claramente marcados, nunca publicados.
  **En curso (autorizada por GSB-075):**
  1. Envío desde la web publicada el 05/12/2026: VERIFICADO, recibo `GSB-2026-000003`
     («PRUEBA P-33 - NO PUBLICAR»), con 1 de 1 fotografía y sin errores.
  2. Recepción: VERIFICADA. El seguimiento con el código privado muestra «pendiente_revision»;
     hay 0 incidencias públicas y `fotos-publicas` está vacío.
  3. Moderación y **rechazo** en el panel: hecho fuera de esta sesión. El cambio quedó registrado
     el 05/12/2026 a las 13:55:42 UTC, después del despliegue de la PR #8. No consta quién lo hizo
     ni el aviso que mostró el panel.
  4. Seguimiento final: VERIFICADO desde fuera (14:03 UTC). Estado «rechazada», no visible en el
     mapa, 0 incidencias públicas. NO VERIFICADO que su foto quede rechazada: lo mostrará la
     fila 10 de la consulta 08.
     Recorrido de rechazo completo de extremo a extremo. Falta que la dirección decida si cierra
     P-33.
- **P-34** ~~Fotos pendientes sin moderar en incidencias rechazadas~~ **Corregido (GSB-073).** Panel
  publicado (PR #8); la capa de base de datos está pendiente de aplicar en producción (P-35). Doble protección:
  1. Panel: «Rechazar» la incidencia rechaza antes sus fotos pendientes (motivo «Incidencia
     rechazada: …») y retira del almacenamiento público las fotos ya aprobadas.
  2. Base de datos (migración `20261205100000`): un disparador rechaza las fotos pendientes o
     aprobadas al pasar la incidencia a «rechazada» o «duplicada», y la migración **regulariza** los
     casos anteriores (p. ej. las fotos de GSB-2026-000001 y 000002), con auditoría por foto.
- **P-35** (GSB-073, revisado en GSB-078) **Aplicar en producción** la migración `20261205100000`
  con `supabase/manual/07-p34-y-retirada.sql` **versión 2**. Procedimiento completo, recuperación y
  reversión en `docs/procedimiento-sql-07.md`: primero la consulta de solo lectura 08 (debe decir
  `NO APLICADA`), después 07 y después 08 otra vez (`APLICADA`). GSB-078 ordena **no ejecutarlo
  todavía**. Lo ejecuta Work, porque este entorno no tiene acceso a la base de producción.
  Verificado en local (16 escenarios de base de datos) y sobre PostgreSQL, Auth y Storage reales de
  Supabase en contenedores (16/16).
- **P-36** (GSB-073) **Borrado real de archivos de `fotos-publicas`.** **VERIFICADO en local con el
  servidor real de Supabase Storage** (GSB-078, `scripts/storage-local/ejecutar.sh`):
  - nadie borra una foto publicada;
  - moderación sin segundo factor no borra;
  - moderación con aal2 borra el archivo de una foto rechazada;
  - administración borra el de una publicación retirada;
  - después el archivo deja de ser accesible por URL.
    **Pendiente en producción:** prueba controlada con un envío de prueba nuevo, que requiere
    autorización (`docs/procedimiento-sql-07.md` §5), tras aplicar 07. `GSB-2026-000003` ya está
    rechazada y no sirve.
- **P-37** (GSB-073) Limitación conocida: si una incidencia rechazada se reabre
  (`rechazada → pendiente_revision`), sus fotos siguen rechazadas y no se pueden volver a aprobar
  desde el panel. Habría que pedir fotos nuevas. Mejora futura si se necesita.
- **GSB-071 y GSB-072**: no se han recibido (no constan en el repositorio, PR ni incidencias).
  Pendiente de que la dirección facilite su contenido.
