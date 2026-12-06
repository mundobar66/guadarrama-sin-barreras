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

| Restricción                             | Motivo                                                                                     | Cómo se levanta                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| Recepción de incidencias nuevas cerrada | Bases jurídicas sin confirmar (art. 13 RGPD); el responsable es un partido político (P-42) | Pasos de «Apertura de la recepción», más abajo |
| Sección «Equipo» retirada del panel     | P-40 (revocación cruzada simultánea)                                                       | Migración con bloqueo + autorización           |
| Purga automática desactivada            | Plazos sin aprobar por VXG                                                                 | Aprobación expresa de los plazos               |
| Copias de seguridad sin activar         | Faltan la migración `20261207100000`, `gsb_copias` y los secretos (P-41)                   | Pasos de `docs/copias-de-seguridad.md`         |

### Cierre también en el servidor (GSB-118)

Hasta GSB-118 el cierre era solo de la **interfaz**: la función `enviar-incidencia` aceptaba
cualquier envío válido hecho directamente, sin la web. **Revisado y corregido en el código:**

- La función solo acepta envíos si el secreto de Supabase `GSB_RECEPCION` vale exactamente
  `abierta`. Sin ese secreto, o con otro valor, responde 503 («La recepción de incidencias está
  cerrada temporalmente…»), sin leer el envío ni tocar la base de datos.
- Está **cerrada por defecto**: abrir o volver a cerrar (por ejemplo, ante un abuso) solo exige
  cambiar el secreto, sin desplegar.
- **Desplegado por Work y verificado desde fuera el 06/12/2026 (GSB-124):** responde **503** con el
  mensaje de cierre, también a un envío multipart, antes de validarlo. Procedimiento de apertura,
  cierre de emergencia y comprobación en `docs/procedimiento-apertura-cierre.md`.

#### Despliegue de la función (Work; Chrome en Android con «Versión para ordenador»)

1. En GitHub, abre `supabase/functions/enviar-incidencia/index.ts` en el commit que indique el
   informe y pulsa **Raw**. Mantén pulsado el texto → **Seleccionar todo** → **Copiar**.
2. En supabase.com/dashboard, abre el proyecto `gfijpxokvfbekuqxyjgm` → **Edge Functions** →
   `enviar-incidencia` → pestaña **Code**.
3. Sustituye todo el contenido de `index.ts` por el texto copiado y pulsa **Deploy updates**.
   - **No** cambies «Verify JWT» ni ningún otro ajuste.
   - **No** crees todavía el secreto `GSB_RECEPCION`.
4. Si el editor no aparece, despliega desde un ordenador con la CLI de Supabase:
   `supabase functions deploy enviar-incidencia --project-ref gfijpxokvfbekuqxyjgm`. Conserva el
   mismo ajuste de «Verify JWT» que tenga ahora.
5. Avisa. Claude lo comprueba desde fuera con un POST de cuerpo no válido, que no registra nada:
   - antes del despliegue responde 400 «Formato de envío no válido» (comprobado el 06/12/2026);
   - después debe responder **503** «La recepción de incidencias está cerrada temporalmente».

## Apertura de la recepción (preparada en GSB-116)

Lo técnico está listo:

- el dominio institucional;
- el CORS;
- la cuarentena;
- la moderación con TOTP;
- el borrado real de fotos (P-36);
- el cierre en el servidor, desplegado y verificado (503).

Faltan estas decisiones y actuaciones:

| #   | Decisión o actuación                                                                                                     | Quién                   | Imprescindible   |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ---------------- |
| 1   | Aprobar las dos bases jurídicas (`docs/ponderacion-interes-legitimo.md` §1 y §2; textos en `BASES_JURIDICAS_PROPUESTAS`) | VXG                     | **Sí**           |
| 2   | Confirmar que se ha aceptado el DPA de Supabase (art. 28)                                                                | Work                    | **Sí**           |
| 3   | Aprobar el compromiso del equipo (`docs/compromiso-equipo-moderacion.md`) y que lo firme cada persona con cuenta         | VXG                     | **Sí**           |
| 4   | Incorporar la ficha al Registro de Actividades (`docs/registro-actividades-tratamiento.md`)                              | VXG                     | **Sí** (art. 30) |
| 5   | ~~Desplegar `enviar-incidencia` con el cierre en el servidor~~ **Hecho y verificado (503, 06/12/2026)**                  | Work                    | **Sí**           |
| 6   | Activar las copias de seguridad (P-41) y comprobar la primera restauración                                               | Work, con instrucciones | Muy recomendable |
| 7   | Aprobar los plazos de conservación (§3 de la ficha)                                                                      | VXG                     | Recomendable     |
| 8   | Abrir, con autorización expresa: secreto `GSB_RECEPCION` = `abierta` (Work) y fusión de la PR de apertura (Claude)       | Work y Claude           | Último paso      |

**Orden del paso 8:**

1. Work crea el secreto en Supabase → _Edge Functions → Secrets_.
2. Claude fusiona la PR de apertura, que cambia `src/config/legal.ts` y muestra el formulario.
3. El despliegue y su verificación posterior comprueban que `/comunicar/` muestra el formulario.
   No se envía ninguna incidencia de prueba.

**Para volver a cerrar en caso de urgencia:** se borra el secreto `GSB_RECEPCION`.

- La función lo consulta en cada petición, y Supabase aplica los secretos sin volver a desplegar
  (según su documentación; NO VERIFICADO en este proyecto).
- El formulario mostrará el mensaje de recepción cerrada al enviar.

## Mejoras posteriores

- **Autenticación:** P-29, «Secure password change» y «Require current password».
- **Equipo:** SMTP y segundo administrador (P-31), tras resolver P-40.
- **Panel:** P-37 y P-38.
- **Conservación:** plazos y purga.
- **Información legal:** inscripción registral, licencias y canal de accesibilidad.
- **Accesibilidad:** auditoría manual de WCAG 2.2 AA.
- **Copias:** rol de solo lectura para las copias.
