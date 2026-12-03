# Pendientes registrados

Fuente: GSB-004 (03/12/2026). Hasta que todos estén resueltos y se complete la auditoría, **no se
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
