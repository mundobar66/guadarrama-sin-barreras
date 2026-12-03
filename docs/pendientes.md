# Pendientes registrados

Fuente: GSB-004 y GSB-008 (03/12/2026). P-01 a P-10 siguen abiertos. Hasta que todos estén resueltos y se complete la auditoría, **no se
declara conformidad con WCAG 2.2 AA**.

| ID   | Pendiente                                                                                                                              | Tipo                  | Fase prevista                |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------- |
| P-01 | Pruebas e2e en **Firefox** y **WebKit** (ahora solo Chromium)                                                                          | Pruebas               | F2 o antes                   |
| P-02 | Pruebas manuales con lectores de pantalla: NVDA + Firefox, VoiceOver (macOS e iOS) y **TalkBack en Android**                           | Accesibilidad         | F6 (y muestreo en cada fase) |
| P-03 | Zoom al **400 %** y espaciado de texto (WCAG 1.4.10 / 1.4.12) comprobados a mano                                                       | Accesibilidad         | F6                           |
| P-04 | **Lighthouse CI**                                                                                                                      | Pruebas               | Por decidir                  |
| P-05 | Incorporación del **logotipo oficial de VXG** (SVG y variantes)                                                                        | Marca, depende de VXG | Cuando se reciba             |
| P-06 | **Colores corporativos definitivos** (HEX oficiales). Hay que volver a pasar las pruebas de contraste                                  | Marca, depende de VXG | Cuando se reciba             |
| P-07 | **Favicon oficial** a partir del logotipo                                                                                              | Marca, depende de VXG | Cuando se reciba             |
| P-08 | Licencia del repositorio (ahora `UNLICENSED` en `package.json`)                                                                        | Decisión de VXG       | Antes del lanzamiento        |
| P-09 | Auditoría manual WCAG 2.2 AA completa                                                                                                  | Accesibilidad         | F6                           |
| P-10 | Actualizar `actions/configure-pages` (v5 usa Node 20, obsoleto; GitHub lo fuerza a Node 24) cuando exista una versión mayor compatible | Mantenimiento         | Cuando esté disponible       |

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
