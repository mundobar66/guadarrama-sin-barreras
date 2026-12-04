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
- **P-24** ~~Programar `gsb.purgar_datos_caducados()`~~ Resuelto en la migración
  `20261203130000_revision_pr5.sql` (pg_cron, diaria). **Pendiente de aplicar en producción.**
- **P-25** Datos legales: responsable VXG y correo secretariageneralvxg@gmail.com (GSB-023).
  **Plazos de conservación PROVISIONALES** (GSB-046): contactos 365 días y fotos rechazadas 30 días,
  con `aprobado_por_vxg = false`. La aprobación por VXG no está acreditada: no se marcan como
  aprobados ni se cambian sin confirmación expresa de la dirección. Mientras no se aprueben, la
  purga diaria no borra contactos ni fotografías rechazadas (ADR-0014).
- **P-26** Proyecto real creado (GSB-016). El token de la API de gestión no tiene `database_read` ni
  `database_write`: la migración `20261203130000` y el rol de administración
  (`supabase/manual/05-intervencion-unica.sql`) están **pendientes de aplicar en producción**.
- **P-27** Comprobar en producción qué cabecera identifica al cliente (`cf-connecting-ip` o
  `x-forwarded-for`). Hasta tener Turnstile (P-23), un atacante podría agotar el límite global de
  300 envíos/hora si la cabecera usada se pudiera falsear.
- **P-28** Subir la longitud mínima de contraseña de 6 a 12 en Supabase (acción humana, ver
  `docs/configuracion-auth-supabase.md`). La web ya exige 12 desde GSB-065.
- **P-29** (GSB-065) Ajustes manuales de Supabase Auth: URL de redirección `/gestion/activar/` y
  plantillas «Invite user» y «Reset password» con `token_hash`
  (`docs/configuracion-auth-supabase.md`). Requiere autorización. Después, la persona titular
  activa su cuenta con «¿Has olvidado la contraseña…?» (guía de moderación, paso 0).
