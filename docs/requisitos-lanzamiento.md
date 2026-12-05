# Requisitos para abrir la plataforma a los vecinos (GSB-103)

Listado **mínimo y definitivo**. La plataforma no se declara operativa ni se cambia
`sitio.enDesarrollo` sin autorización expresa de la dirección.

## Ya cumplido (VERIFICADO en producción)

- Envío público con fotos, recibo y código privado: P-33 y P-36.
- Moderación previa obligatoria y administración con contraseña y TOTP: GSB-068.
- Rechazo con borrado real de las fotos públicas: P-34, P-35 y P-36.
- Retirada auditada disponible solo para administración: SQL 07 v3.
- Consulta del seguimiento con el código privado: `/seguimiento/`, P-39.
- Mapa y listado públicos, sin ninguna incidencia de prueba publicada.
- Comprobación automática de la web publicada tras cada despliegue (`verificar-publicacion`).

## A. Requisitos técnicos imprescindibles

| #   | Requisito                                                                                                                                                           | Quién                           | Estado                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------- |
| A1  | P-28: longitud mínima de contraseña de 12 en el servidor (`docs/autenticacion-pendientes.md` §7, paso 1; unos 2 minutos). Cierra la única vía de contraseñas cortas | Work, con autorización          | Pendiente de decisión |
| A2  | Incorporar a la web los datos legales del apartado B, en una PR revisada, con CI y verificación posterior al despliegue en verde                                    | Claude, cuando VXG los facilite | Pendiente de B        |
| A3  | Último paso, tras autorización: `sitio.enDesarrollo = false` y declaración operativa; comprobar después la web publicada                                            | Claude, con autorización        | Pendiente             |

## B. Requisitos legales y de protección de datos (deciden VXG; artículo 13 del RGPD y artículo 10 de la LSSI)

| #   | Dato o decisión                                                                                                                   | Marcador en la web                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| B1  | Forma jurídica, NIF y domicilio de VXG                                                                                            | `aviso-legal/page.tsx:19–21`, `privacidad/page.tsx:54–56` |
| B2  | Base jurídica de la gestión y la publicación (propuesta: artículo 6.1.f)                                                          | `privacidad/page.tsx:154`                                 |
| B3  | Base jurídica de la prevención de abusos (propuesta: artículo 6.1.f y considerando 49)                                            | `privacidad/page.tsx:162`                                 |
| B4  | Existencia o no de delegado o delegada de protección de datos                                                                     | `privacidad/page.tsx:60`                                  |
| B5  | Región del centro de datos de Supabase (la lee Work en _Project Settings → General_)                                              | `privacidad/page.tsx:227`                                 |
| B6  | Criterio sobre datos de salud en las descripciones (artículo 9): describir la barrera y no a la persona, y moderar esas menciones | Normas y moderación                                       |

Las propuestas razonadas están en `docs/datos-pendientes-vxg.md`. No son asesoramiento jurídico.

## C. Mejoras posteriores (no impiden la puesta en servicio)

- **Autenticación:**
  - P-29: plantillas con `token_hash`;
  - «Secure password change» y «Require current password».

  Todas están en el procedimiento D3 y requieren autorización.

- **Equipo:**
  - SMTP propio, y después segundo administrador (P-31, PR #14 sin fusionar);
  - **P-40** debe resolverse antes de habilitar varias cuentas de administración.
- **P-37:** restauración de fotos al reabrir una incidencia (migración preparada, no aplicada).
- **P-38:** limitaciones del seguimiento en el panel.
- **Conservación:**
  - aprobación de los plazos (puntos 8–10 de `docs/datos-pendientes-vxg.md`);
  - activación de la purga.

  Mientras tanto, la web explica que el borrado automático no está activo y cómo pedir la
  supresión.

- **Documentación legal pendiente:**
  - registros;
  - contratos de encargo y transferencias;
  - licencias de textos, fotos y código;
  - canal de accesibilidad.
- **Accesibilidad:** auditoría manual de WCAG 2.2 AA. Hasta entonces no se afirma su cumplimiento.
- **Riesgos aceptados del plan gratuito de Supabase:**
  - pausa por inactividad;
  - sin copias de seguridad descargables.

  Conviene que VXG lo valore antes de que haya muchas incidencias.
