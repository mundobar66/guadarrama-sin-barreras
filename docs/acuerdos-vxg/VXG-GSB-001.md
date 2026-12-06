# VXG-GSB-001 · Decisiones de Vecinos por Guadarrama sobre el tratamiento de datos de «Guadarrama sin barreras»

| Campo                   | Contenido                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------- |
| **Referencia interna**  | VXG-GSB-001                                                                         |
| **Fecha de aprobación** | 06/12/2026                                                                          |
| **Responsable**         | Vecinos por Guadarrama (VXG), responsable del tratamiento                           |
| **Quién aprueba**       | El representante autorizado de VXG                                                  |
| **Cómo consta**         | Comunicado por la dirección técnica del proyecto en el documento GSB-137            |
| **Naturaleza**          | **Aprobación interna de VXG** como responsable del tratamiento                      |
| **Lo que NO es**        | No es una validación jurídica externa ni un acuerdo de un órgano directivo concreto |

> **Sobre la acreditación.** Este documento recoge lo que GSB-137 comunica. En el repositorio
> **no constan** el nombre ni el cargo del representante, ni un acuerdo de un órgano directivo, y
> **no se inventan**. VXG conserva internamente, fuera de este repositorio público, la acreditación
> de la decisión y, si lo desea, la versión imprimible firmada.
>
> **Sobre la validación jurídica.** La revisión por el servicio externo de protección de datos de
> VXG (SoftwareLOPD/Consulpyme) quedó aplazada (GSB-110) y **no consta realizada**. Estas
> decisiones son de VXG, que puede someterlas a esa revisión cuando lo considere.

## 1. Decisiones aprobadas

| #   | Decisión                                                                                                        | Documento de referencia                                   |
| --- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | **Interés legítimo** (art. 6.1.f RGPD) como base para **gestionar y publicar las incidencias moderadas**        | `docs/ponderacion-interes-legitimo.md` §1                 |
| 2   | **Interés legítimo** (art. 6.1.f y considerando 49 RGPD) como base para **prevenir abusos**                     | `docs/ponderacion-interes-legitimo.md` §2                 |
| 3   | **Consentimiento** (art. 6.1.a RGPD) para los **datos de contacto voluntarios** (nombre y correo)               | `docs/ponderacion-interes-legitimo.md` §3                 |
| 4   | Uso del **buzón de Secretaría General** (`secretariageneralvxg@gmail.com`) para contestar y ejercer derechos    | `docs/compromiso-equipo-moderacion.md` §4                 |
| 5   | **Compromiso obligatorio** del equipo de moderación, firmado por cada persona antes de recibir su cuenta        | `docs/acuerdos-vxg/compromiso-individual-moderacion.md`   |
| 6   | **Prohibición** de usar los datos para **captación o campañas políticas**                                       | `docs/ponderacion-interes-legitimo.md` §4 y compromiso §2 |
| 7   | **Incorporación** del tratamiento al Registro de Actividades de Tratamiento de VXG                              | `docs/registro-actividades-tratamiento.md`                |
| 8   | **Plazos de conservación** propuestos en GSB-119 y GSB-125, **sujetos a revisión** y **sin activar las purgas** | §2 de este documento                                      |

Los textos de las bases que verá la ciudadanía son los de `BASES_JURIDICAS_PROPUESTAS` en
`src/config/legal.ts`, sin cambios de redacción.

## 2. Plazos de conservación aprobados (decisión 8)

| Dato                                                       | Plazo aprobado                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Contactos (nombre, correo y fecha del consentimiento)      | 365 días tras el cierre de la incidencia, o antes si la persona retira el consentimiento o pide la supresión |
| Fotografías rechazadas (cuarentena privada)                | 30 días tras el rechazo                                                                                      |
| Fotografías publicadas                                     | Mientras la incidencia esté publicada                                                                        |
| Incidencias publicadas (sin datos personales tras moderar) | Indefinido, como registro público de accesibilidad, con **revisión anual**                                   |
| Incidencias rechazadas o duplicadas, con su historial      | 365 días tras el cierre                                                                                      |
| Historial de estados                                       | El mismo que su incidencia                                                                                   |
| Registro de acciones del equipo (auditoría)                | 3 años                                                                                                       |
| Huella seudonimizada de los envíos                         | 1 día                                                                                                        |
| Intentos fallidos de seguimiento                           | 7 días                                                                                                       |
| Cuentas del equipo                                         | Mientras la persona colabore; revocación al causar baja                                                      |
| Copias de seguridad cifradas                               | 90 días (copias **suspendidas**, GSB-131)                                                                    |

**Sujetos a revisión:** VXG los revisa al menos una vez al año o cuando cambie el tratamiento.

**Sin activar las purgas.** Aprobar los plazos **no** borra nada:

- en la base de datos, `gsb.configuracion.aprobado_por_vxg` sigue en `false`;
- activar el borrado automático exige una autorización expresa aparte (`docs/conservacion-y-purgas.md`);
- mientras tanto, la página de Privacidad informa de los plazos aprobados y de que el borrado
  automático aún no está activo, y las supresiones se atienden a petición;
- se recomienda activar el borrado **antes de que pasen 30 días desde la apertura**, porque es el
  primer plazo que vencería (fotografías rechazadas).

## 3. Lo que esta aprobación NO autoriza (GSB-137)

- abrir la recepción pública;
- fusionar la PR #19;
- crear el secreto `GSB_RECEPCION=abierta`;
- activar purgas;
- modificar producción;
- contratar servicios.

## 4. Requisitos de apertura que siguen pendientes

| Requisito                                                             | Quién              |
| --------------------------------------------------------------------- | ------------------ |
| Firma del compromiso por cada persona con cuenta del equipo           | VXG y cada persona |
| Entidad contractual y versión del DPA de Supabase, anotadas en el RAT | Work               |
| Constancia de que la ficha se ha incorporado al RAT de VXG            | VXG                |
| Autorización expresa de apertura de la dirección                      | Dirección técnica  |

Detalle en `docs/requisitos-lanzamiento.md`.

## 5. Conservación interna

- VXG guarda en su archivo interno, **fuera de GitHub**:
  - la versión imprimible de este documento;
  - los compromisos individuales firmados;
  - la acreditación de la decisión.
- El repositorio público solo contiene este resumen, **sin datos personales**: no figuran nombres,
  firmas ni la lista del equipo.
- El buzón de Secretaría General es un buzón institucional que ya figura en la página de Privacidad.
