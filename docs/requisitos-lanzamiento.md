# Puesta en servicio (GSB-106, GSB-107)

La persona titular autorizó la puesta en marcha de la página pública (GSB-106). Se publica la web y
el mapa. **Solo se limita la función afectada por impedimentos:** la recepción de incidencias
nuevas.

## Disponible

- **Mapa y listado público**: hoy, sin ninguna incidencia publicada.
- **Fichas públicas.**
- **Consulta del estado** con el código privado (`/seguimiento/`).
- **Información pública:**
  - El proyecto;
  - Cómo participar;
  - Normas de publicación;
  - Accesibilidad, sin declarar cumplimiento;
  - Privacidad;
  - Aviso legal, con la identificación del titular.
- **Panel de moderación** con contraseña y TOTP (sin la sección «Equipo»).
- La web **ya no se identifica como versión en desarrollo** y se puede indexar en buscadores.

## Restricciones activas

| Restricción                             | Motivo                                                                                     | Cómo se levanta                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Recepción de incidencias nuevas cerrada | Bases jurídicas sin confirmar (art. 13 RGPD); el responsable es un partido político (P-42) | VXG las confirma con su servicio de protección de datos → se rellenan en `src/config/legal.ts` |
| Sección «Equipo» retirada del panel     | P-40 (revocación cruzada simultánea)                                                       | Migración con bloqueo + autorización                                                           |
| Purga automática desactivada            | Plazos sin aprobar por VXG                                                                 | Aprobación expresa de los plazos                                                               |
| Copias de seguridad sin activar         | Faltan los secretos del entorno `copias-seguridad` (P-41)                                  | Pasos de `docs/copias-de-seguridad.md`                                                         |

El cierre de la recepción es de la **interfaz**. La función del servidor `enviar-incidencia`
sigue activa, y alguien que la llame directamente, sin la web, podría enviar datos. Para cerrarla
también en el servidor habría que desactivarla en Supabase, lo que exige autorización. Todo lo que
llegue se modera y no se publica sin revisión.

## Apertura de la recepción (preparada en GSB-116)

Todo lo técnico está listo: el dominio institucional, el CORS, la cuarentena, la moderación con
TOTP y el borrado real de fotos (P-36). Faltan solo estas decisiones y actuaciones:

| #   | Decisión o actuación                                                                                                     | Quién                    | Imprescindible   |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------ | ---------------- |
| 1   | Aprobar las dos bases jurídicas (`docs/ponderacion-interes-legitimo.md` §1 y §2; textos en `BASES_JURIDICAS_PROPUESTAS`) | VXG                      | **Sí**           |
| 2   | Confirmar que se ha aceptado el DPA de Supabase (art. 28)                                                                | VXG / Work               | **Sí**           |
| 3   | Asumir las medidas organizativas de separación (§4 de la ponderación)                                                    | VXG                      | **Sí**           |
| 4   | Activar las copias de seguridad (P-41) y comprobar la primera restauración                                               | Work, con instrucciones  | Muy recomendable |
| 5   | Aprobar los plazos de conservación (365 / 30 días)                                                                       | VXG                      | Recomendable     |
| 6   | Abrir: en `src/config/legal.ts`, sustituir los dos `null` por los textos aprobados; PR, CI y despliegue                  | Claude, con autorización | Último paso      |

La recepción se abre solo con el paso 6. La verificación posterior al despliegue comprueba que la
web publicada responde. La prueba remota «recepción cerrada» se sustituirá en esa misma PR por la
de «formulario disponible».

## Mejoras posteriores

- **Autenticación:** P-29, «Secure password change» y «Require current password».
- **Equipo:** SMTP y segundo administrador (P-31), tras resolver P-40.
- **Panel:** P-37 y P-38.
- **Conservación:** plazos y purga.
- **Información legal:** inscripción registral, licencias y canal de accesibilidad.
- **Accesibilidad:** auditoría manual de WCAG 2.2 AA.
- **Copias:** rol de solo lectura para las copias.
