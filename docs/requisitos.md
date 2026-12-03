# Requisitos aprobados

Fuente: informe de análisis (GSB-001) y autorización GSB-002 (03/12/2026) de la dirección técnica.

## Decisiones técnicas (GSB-002 §1)

- Next.js con exportación estática, TypeScript estricto y Tailwind CSS.
- GitHub Pages en `https://mundobar66.github.io/guadarrama-sin-barreras/`. Configurar `basePath`
  y `trailingSlash` y dejar preparada la migración a un dominio propio.
- Supabase en **plan gratuito**, sin contratar servicios de pago y **sin mecanismos artificiales
  para evitar la suspensión del proyecto**.
- Leaflet y OpenStreetMap.
- Cloudflare Turnstile como antispam inicial, **pendiente de pruebas de accesibilidad** y de configuración.
- Sin analítica inicialmente.
- Identidad azul, verde y blanco. Espacio reservado para el logotipo oficial de VXG, **sin inventar ninguno**.

## Requisitos funcionales para fases posteriores (GSB-002 §2)

| ID    | Requisito                                                                                                                                        | Fase  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| RF-01 | Cubrir todo el término municipal, incluidas urbanizaciones y barrios periféricos                                                                 | F2–F3 |
| RF-02 | Obtener y verificar el **polígono municipal oficial** antes del lanzamiento público                                                              | F1/F6 |
| RF-03 | Contemplar discapacidad física, visual, auditiva y cognitiva, movilidad reducida, personas mayores y familias con carritos                       | todas |
| RF-04 | Fotos: **1 obligatoria** (propuesta inicial), 3 recomendadas, **6 como máximo**, con una **alternativa accesible** para quien no pueda aportarla | F3    |
| RF-05 | Fotos del **antes** y del **después**                                                                                                            | F1/F4 |
| RF-06 | Moderación previa obligatoria de incidencias y fotos                                                                                             | F1/F4 |
| RF-07 | Roles diferenciados de **administrador** y **moderador**                                                                                         | F1/F4 |
| RF-08 | **Doble factor (MFA)** para el panel de gestión                                                                                                  | F4    |
| RF-09 | **Código privado de seguimiento** aleatorio, no predecible y separado del identificador público                                                  | F1/F3 |
| RF-10 | El código público secuencial **nunca** sirve como credencial                                                                                     | F1/F3 |
| RF-11 | Validar y **recodificar las fotos en un entorno de confianza** antes de publicarlas, sin depender solo del navegador                             | F3/F4 |
| RF-12 | Las **vistas públicas no pueden eludir RLS**                                                                                                     | F1    |
| RF-13 | Diferenciar las actuaciones de **VXG** de las actuaciones **acreditadas del Ayuntamiento**                                                       | F1/F4 |
| RF-14 | No marcar una incidencia como **solucionada sin comprobarlo**                                                                                    | F1/F4 |
| RF-15 | **No usar incidencias ficticias** que puedan confundirse con reales                                                                              | todas |
| RF-16 | No asumir la forma jurídica de VXG ni inventar datos legales                                                                                     | F5    |
| RF-17 | No afirmar el cumplimiento de WCAG 2.2 AA sin una auditoría completa                                                                             | todas |

## Decisiones para la fase F1 (GSB-004)

Se aprueban para cuando se autorice la F1, **que todavía no está autorizada**:

- Las pruebas de RLS se harán con PostgreSQL local, la CLI de Supabase o contenedores en CI, **sin
  el proyecto real**.
- **No se crea todavía el proyecto real de Supabase.** No se contratan servicios de pago.
- Las categorías y estados del informe inicial quedan aprobados **provisionalmente** y podrán
  ampliarse. Las categorías deberán incluir también **barreras sensoriales y cognitivas**.
- **Catálogo inicial de categorías (GSB-008, provisional y ampliable):** Aceras y pavimentos ·
  Vados y rebajes · Escalones y ausencia de rampas · Rampas inadecuadas · Obstáculos en la vía
  pública · Pasos de peatones · Aparcamientos PMR · Accesos a edificios públicos · Paradas y
  transporte público · Parques y espacios públicos · Señalización e iluminación · Barreras visuales ·
  Barreras auditivas · Barreras cognitivas y de comprensión · Otras. Una incidencia puede tener
  **varias categorías y varios perfiles afectados** sin duplicarse.
- El plazo de conservación de los datos personales será **configurable** y queda pendiente de
  aprobación legal.
- Se mantiene la separación entre administradores y moderadores.
- Habrá que verificar que las vistas y funciones públicas no dan acceso a datos privados ni
  permiten eludir RLS.
