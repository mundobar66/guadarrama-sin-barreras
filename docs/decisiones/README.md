# Registro de decisiones técnicas (ADR)

| ADR                                                    | Título                                                                      | Estado                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------- | --------------------------------- |
| [0001](ADR-0001-exportacion-estatica-github-pages.md)  | Next.js con exportación estática en GitHub Pages                            | Aceptada                          |
| [0002](ADR-0002-versiones-fijadas.md)                  | Versiones fijadas de TypeScript, ESLint y Playwright                        | Aceptada                          |
| [0003](ADR-0003-ruta-base-configurable.md)             | Ruta base configurable y migración a dominio propio                         | Aceptada                          |
| [0004](ADR-0004-tailwind-y-tokens.md)                  | Tailwind CSS v4 con tokens y contraste verificado                           | Aceptada                          |
| [0005](ADR-0005-estrategia-accesibilidad.md)           | Estrategia de accesibilidad y pruebas                                       | Aceptada                          |
| [0006](ADR-0006-logotipo-y-marca.md)                   | Logotipo reservado y paleta provisional                                     | Aceptada                          |
| [0007](ADR-0007-privacidad-por-defecto.md)             | Sin analítica, sin recursos de terceros y sin indexar durante el desarrollo | Aceptada                          |
| [0008](ADR-0008-servicios-externos-futuros.md)         | Supabase gratuito y Turnstile pendiente de evaluación                       | Aceptada (para fases posteriores) |
| [0009](ADR-0009-esquemas-y-escritura-por-funciones.md) | Esquema privado `gsb`, API `api` y escritura solo mediante funciones        | Propuesta (F1)                    |
| [0010](ADR-0010-roles-mfa-y-revocacion.md)             | Roles separados, MFA obligatorio y revocación inmediata                     | Propuesta (F1)                    |
| [0011](ADR-0011-codigos-publico-y-privado.md)          | Código público secuencial y código privado aleatorio guardado como hash     | Propuesta (F1)                    |
| [0012](ADR-0012-historial-y-auditoria-inmutables.md)   | Historial encadenado y auditoría de solo inserción                          | Propuesta (F1)                    |
| [0013](ADR-0013-pruebas-de-base-de-datos.md)           | Pruebas de seguridad con PostgreSQL local y simulación de Supabase          | Propuesta (F1)                    |
| [0014](ADR-0014-conservacion-configurable.md)          | Plazos de conservación configurables y purgado condicionado a VXG           | Propuesta (F1)                    |
| [0015](ADR-0015-mapa-publico.md)                       | Mapa público con Leaflet y listado equivalente                              | Propuesta (F2)                    |
| [0016](ADR-0016-paleta-derivada-del-logotipo.md)       | Paleta derivada del logotipo (valores aproximados)                          | Propuesta (F2)                    |
| [0017](ADR-0017-datos-de-prueba-en-e2e.md)             | Datos de prueba solo en e2e, mediante interceptación                        | Propuesta (F2)                    |
| [0018](ADR-0018-lanzamiento-f3.md)                     | Lanzamiento mínimo de la F3                                                 | Propuesta (F3)                    |
| [0019](ADR-0019-activacion-cuenta-equipo.md)           | Activación de la cuenta del equipo y recuperación de la contraseña          | Propuesta (GSB-065)               |
| [0020](ADR-0020-confirmacion-retirada-y-fotos.md)      | Confirmación de publicación, fotos de incidencias cerradas y retirada       | Propuesta (GSB-073)               |
| [0021](ADR-0021-puesta-en-servicio-y-copias.md)        | Puesta en servicio con recepción condicionada y copias cifradas             | Aceptada (GSB-106)                |
| [0022](ADR-0022-copias-cifrado-en-origen.md)           | Copias de seguridad cifradas en origen con clave pública                    | Aceptada, sin activar (GSB-139)   |
| [0023](ADR-0023-callejero-y-seleccion-de-ubicacion.md) | Callejero estático oficial y selección táctil de la ubicación               | Aceptada (GSB-184/185)            |
| [0024](ADR-0024-activaciones-expresas-y-roles.md)      | Activaciones expresas y serialización de las operaciones de equipo          | Propuesta (GSB-199/204)           |
| [0025](ADR-0025-recuperacion-por-correo.md)            | Recuperación de incidencias por correo                                      | Aceptada (GSB-219), sin activar   |
| [0026](ADR-0026-turnstile.md)                          | Cloudflare Turnstile contra envíos automáticos                              | Aceptada (GSB-223), sin activar   |

Formato: contexto → decisión → consecuencias. Las decisiones nuevas se añaden con el siguiente número.
