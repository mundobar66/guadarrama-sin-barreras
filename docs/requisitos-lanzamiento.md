# Puesta en servicio (GSB-106, GSB-107)

> **Estado vigente GSB-215/216 (10/12/2026; evidencia GSB-212, 09/12).** Recepción abierta.
> P-40 aplicado y P-27 corregido/desplegado. No repetir apertura, SQL 10/13/17 ni despliegues ya cotejados.
> «Equipo» sin habilitar: falta SMTP y segunda persona con firma/RAT/TOTP/custodia y autorización.
> Copias y purgas generales sin activar. Las instrucciones de apertura y cierre de abajo son históricas;
> no se ejecutan en esta preparación. Pendientes actuales en `activaciones-pendientes.md`.

La persona titular autorizó la puesta en marcha de la página pública (GSB-106). Se publica la web y
el mapa. **Solo se limita la función afectada por impedimentos:** la recepción de incidencias
nuevas.

## Disponible

- **Recepción de incidencias** (apertura GSB-118, con autorización expresa):
  - formulario en `/comunicar/`, con las bases jurídicas aprobadas por VXG;
  - en el servidor, el secreto `GSB_RECEPCION` = `abierta`.
- **Mapa y listado público.**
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

| Restricción                         | Motivo                                                                        | Cómo se levanta                                     |
| ----------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------- |
| Sección «Equipo» retirada del panel | P-40 resuelto; falta SMTP/segunda persona y habilitación autorizada           | Procedimiento SMTP/equipo y autorización específica |
| Purga automática desactivada        | Plazos aprobados por VXG (VXG-GSB-001), purgas sin activar                    | Autorización expresa de activación                  |
| Copias de seguridad sin activar     | SQL 10 y 13 aplicados (GSB-164); faltan la clave de VXG y los secretos (P-41) | Pasos de `docs/copias-de-seguridad.md`              |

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

## Imprescindible antes de abrir y lo que puede esperar (GSB-131)

**Imprescindible** (sin esto no se abre):

| Cuestión                                        | Estado                                                                                                                         | Qué falta                                                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Bases jurídicas (art. 6 y 13 RGPD)              | **Aprobadas por VXG el 06/12/2026 (VXG-GSB-001)**. Aprobación interna, no validación jurídica externa                          | Nada                                                                                                          |
| Contrato de encargo con Supabase (art. 28)      | DPA incorporado a sus condiciones de servicio (GSB-129)                                                                        | **Anotar** en el RAT la entidad contractual y la versión o fecha del DPA. Es una consulta, no una negociación |
| Compromiso del equipo y ficha del RAT (art. 30) | **Aprobados por VXG (VXG-GSB-001)**. Documento individual preparado, **pendiente de firma**                                    | **Firma de cada persona con cuenta** y constancia de que la ficha está en el RAT de VXG                       |
| Cierre de emergencia del servidor               | **Desplegado y verificado** (503, GSB-125)                                                                                     | Nada                                                                                                          |
| No tratar datos personales en GitHub sin DPA    | **Cumplido mientras las copias sigan suspendidas** (el flujo nunca ha copiado nada: su única ejecución terminó sin configurar) | Mantener el entorno `copias-seguridad` sin secretos                                                           |

**Puede resolverse después**, con una garantía provisional suficiente:

| Cuestión                                     | Garantía provisional                                                                                                                                 | Plazo recomendado                                                                            |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| DPA de GitHub para la cuenta personal        | GitHub no recibe datos personales de la plataforma: solo los registros técnicos de las visitas a Pages, informados en Privacidad. Copias suspendidas | Decisión de VXG (P-47) antes de activar las copias                                           |
| Copias de seguridad (P-41)                   | Durabilidad de Supabase, volumen bajo y exportación manual mensual fuera de GitHub (NO VERIFICADA la exportación desde el panel)                     | Cifrado en origen **desarrollado (GSB-139)**; activación con autorización                    |
| Plazos de conservación y purgas (P-44, P-45) | Plazos **aprobados por VXG (VXG-GSB-001)**; purgas preparadas **sin activar**. Privacidad informa de los plazos (PR #19)                             | **Antes de que pasen 30 días desde la apertura** (plazo propuesto para las fotos rechazadas) |
| Comprobación de pg_cron (P-46)               | **Cerrada (GSB-148):** `gsb-purga-diaria` activa (limpieza técnica diaria); **pg_net no instalado**                                                  | pg_net, solo para programar `purgar-archivos` al activar las purgas                          |

## Apertura de la recepción (preparada en GSB-116)

Lo técnico está listo:

- el dominio institucional;
- el CORS;
- la cuarentena;
- la moderación con TOTP;
- el borrado real de fotos (P-36);
- el cierre en el servidor, desplegado y verificado (503).

Faltan estas decisiones y actuaciones:

| #   | Decisión o actuación                                                                                                     | Quién            | Imprescindible   |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ---------------- | ---------------- |
| 1   | ~~Aprobar las dos bases jurídicas~~ **Aprobadas el 06/12/2026 (VXG-GSB-001)**                                            | VXG              | **Sí**           |
| 2   | DPA de Supabase (art. 28): **incorporado a sus condiciones de servicio (GSB-129)**. Falta anotar la entidad y la versión | Work             | **Sí** (anotar)  |
| 3   | Compromiso **aprobado (VXG-GSB-001)**; falta que lo firme cada persona con cuenta (`docs/acuerdos-vxg/`)                 | VXG              | **Sí**           |
| 4   | Incorporación al RAT **aprobada (VXG-GSB-001)**; falta la constancia de que se ha incorporado                            | VXG              | **Sí** (art. 30) |
| 5   | ~~Desplegar `enviar-incidencia` con el cierre en el servidor~~ **Hecho y verificado (503, 06/12/2026)**                  | Work             | **Sí**           |
| 6   | Copias (P-41): SQL 10 y 13 **aplicados (GSB-164)**, **sin activar**; faltan la clave de VXG y los secretos               | Dirección y VXG  | No (provisional) |
| 7   | ~~Aprobar los plazos de conservación~~ **Aprobados (VXG-GSB-001)**; activar las purgas, con autorización aparte          | Dirección y Work | Recomendable     |
| 8   | Abrir, con autorización expresa: secreto `GSB_RECEPCION` = `abierta` (Work) y fusión de la PR de apertura (Claude)       | Work y Claude    | Último paso      |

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
- **Equipo:** SMTP y segundo administrador (P-31); P-40 ya aplicado y comprobado.
- **Panel:** P-37 y P-38.
- **Conservación:** plazos y purga.
- **Información legal:** inscripción registral, licencias y canal de accesibilidad.
- **Accesibilidad:** auditoría manual de WCAG 2.2 AA.
- **Copias:** rol sin lectura de tablas, solo exportación cifrada (SQL 13 aplicado); activación pendiente.
