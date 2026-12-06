# Ponderación del interés legítimo y requisitos de protección de datos (GSB-116)

**Borrador técnico para la decisión de Vecinos por Guadarrama (VXG), responsable del tratamiento
(partido político, NIF G88307038).** No es asesoramiento jurídico ni una validación. La revisión de
SoftwareLOPD está aplazada (GSB-110). VXG decide si lo aprueba, lo modifica o lo somete antes a su
servicio de protección de datos.

Describe la plataforma tal como funciona en `main` (verificado en el código y en P-33 y P-36).

## 1. Gestión y publicación moderada de incidencias (art. 6.1.f RGPD)

### 1.1 Interés legítimo

Detectar, documentar y dar a conocer las barreras de accesibilidad del término municipal de
Guadarrama, para que se solucionen. Es un interés:

- lícito: favorece la accesibilidad universal, en línea con el Real Decreto Legislativo 1/2013;
- concreto y actual: la plataforma existe para eso;
- propio de VXG como responsable.

### 1.2 Necesidad

| Dato                       | ¿Necesario?                                      | Minimización aplicada                                                                                                            |
| -------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Ubicación de la barrera    | Sí: sin ella no se puede localizar ni solucionar | Solo el punto elegido. La geolocalización del dispositivo no se envía                                                            |
| Tipo, título y descripción | Sí                                               | Ayuda del formulario: «describe la barrera, no a las personas». Moderación previa que puede editar el texto                      |
| Fotografías (opcionales)   | Útiles para documentar                           | Reducción y eliminación de EXIF en el dispositivo y en el servidor. Cuarentena privada. Nunca se publican personas ni matrículas |
| Nombre y correo            | **No** para esta finalidad: van aparte (§3)      | —                                                                                                                                |

No hay registro ni cuentas ciudadanas, y no se recoge la IP junto a la incidencia.

### 1.3 Ponderación con los derechos de las personas

- **Expectativa razonable.** Quien comunica una barrera en una plataforma pública de accesibilidad
  espera que se revise y, si procede, se publique. La información se da antes de enviar.
- **Impacto.** Es bajo:
  - lo que se publica no contiene datos personales (moderación previa obligatoria);
  - nunca se publican el nombre ni el correo;
  - las fotos con personas se rechazan.
- **Garantías:**
  - moderación con contraseña y TOTP y auditoría de cada acción;
  - retirada auditada de publicaciones;
  - borrado real de las fotos rechazadas (P-36);
  - derecho de oposición y supresión por correo;
  - base de datos y fotografías alojadas en la UE (eu-central-1). No todo se trata solo en la
    UE: hay acceso de soporte de Supabase desde EE. UU., registros técnicos de GitHub (EE. UU.) y
    de OpenStreetMap (Reino Unido), y copias cifradas en GitHub (ver la ficha del RAT, §1 y §2).
- **Riesgo específico de partido político.** El hecho de enviar podría interpretarse como afinidad
  política (art. 9). Se mitiga con la separación del §4 y con el aviso «comunicar una incidencia
  no supone afiliación ni apoyo a ninguna opción política».

**Conclusión propuesta:** el interés legítimo prevalece, con las garantías indicadas. Texto
preparado: `BASES_JURIDICAS_PROPUESTAS.gestion` en `src/config/legal.ts`.

## 2. Prevención de abusos y seguridad (art. 6.1.f y considerando 49)

- **Interés:** proteger la plataforma frente a envíos masivos o automatizados y frente a la
  enumeración de códigos de seguimiento. El considerando 49 reconoce expresamente la seguridad de
  la red y de la información.
- **Necesidad:** se guarda una huella seudonimizada, un resumen con clave secreta y **no la IP**.
  - En los envíos se conserva **un día**.
  - En los intentos fallidos de seguimiento, el plazo **previsto** es de 7 días, pero su borrado
    automático aún no está activo (§5.1).

  No hay alternativa menos intrusiva con el mismo efecto: los avisos visuales no frenan a un
  robot.

- **Ponderación:** el impacto es mínimo (dato seudonimizado, de muy corta duración y sin uso para
  otra cosa) y protege también a quienes usan la plataforma.

**Conclusión propuesta:** el interés legítimo prevalece. Texto preparado:
`BASES_JURIDICAS_PROPUESTAS.abusos`.

## 3. Datos de contacto voluntarios: consentimiento (art. 6.1.a), revisado

| Requisito del consentimiento | Situación (verificada en el código)                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Libre                        | El correo es opcional; la incidencia se envía igual sin él                                                                                          |
| Específico                   | Casilla propia: «Consiento que se guarde mi correo para contactarme sobre esta incidencia»                                                          |
| Inequívoco                   | La casilla no está marcada de antemano. El servidor rechaza guardar el contacto sin ella (función `enviar-incidencia` y `gsb.registrar_incidencia`) |
| Informado                    | Ayuda junto a la casilla y página de Privacidad                                                                                                     |
| Revocable                    | Por correo a `secretariageneralvxg@gmail.com`. Se registra `consentimiento_en`                                                                      |
| Acceso restringido           | Solo moderación con TOTP, mediante `api.ver_contacto`, con auditoría de cada consulta y límite por hora                                             |

Correcto. Solo falta la decisión sobre el plazo (§5.1).

## 4. Separación respecto de afiliados, simpatizantes y actividad política

**Medidas técnicas, ya vigentes:**

- proyecto de Supabase propio y exclusivo (`gfijpxokvfbekuqxyjgm`), sin conexión con ningún otro
  sistema de VXG;
- sin cuentas ciudadanas;
- sin exportación masiva: los contactos se consultan de uno en uno, con auditoría y límite por
  hora;
- la auditoría no se puede modificar.

**Compromiso publicado en Privacidad:**

- uso exclusivo para la gestión de incidencias;
- ningún uso electoral, de afiliación, de propaganda ni de comunicación política;
- ninguna incorporación a ficheros de afiliados, simpatizantes o contactos.

**Medidas organizativas que VXG debe asumir al abrir:**

1. Las cuentas de moderación son personales y solo para esta plataforma.
2. Está prohibido copiar contactos a otras herramientas de VXG, como listas de correo, CRM o
   grupos de mensajería.
3. Para contestar, se usa un buzón dedicado o el de Secretaría General, sin incorporar las
   direcciones a ninguna lista.
4. Las personas del equipo deben conocer este compromiso por escrito.

## 5. Otros requisitos esenciales

### 5.1 Conservación

Los plazos son provisionales y la purga está desactivada:

- contactos: 365 días tras el cierre;
- fotos rechazadas: 30 días;
- envíos: un día.

La web informa del **criterio** («hasta que pidas su supresión o se apruebe el plazo»), lo que es
admisible para empezar (art. 13.2.a). **Se recomienda que VXG apruebe los plazos en la misma
decisión de apertura.** La propuesta completa (fotos, contactos, incidencias, historial y
auditoría) está en `docs/registro-actividades-tratamiento.md` §3 (GSB-118). Después, la activación de la purga (`aprobado_por_vxg`) es una operación
aparte y autorizada.

### 5.2 Encargados del tratamiento

| Proveedor                                                    | Tratamiento                                                                        | Situación                                                                                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase (base de datos, almacenamiento, funciones, cuentas) | Todos los datos; alojamiento en la región UE (eu-central-1), soporte desde EE. UU. | **DPA disponible; falta confirmar que se ha aceptado** (imprescindible, art. 28). Puede haber acceso de soporte desde EE. UU.: las garantías las cubre el propio DPA |
| GitHub (Pages y copias)                                      | Registros técnicos del servidor web; copias **cifradas** con clave de VXG          | Condiciones de GitHub. Las copias no son legibles para GitHub                                                                                                        |
| OpenStreetMap                                                | IP del navegador al cargar las teselas                                             | Informado en Privacidad                                                                                                                                              |

### 5.3 Categorías especiales (art. 9)

- **Salud o discapacidad.** Una descripción puede revelarlas. Mitigación aplicada en esta PR:
  - la ayuda del formulario pide «describe la barrera, no a las personas… ni información sobre tu
    salud»;
  - las normas indican que esa información se retira antes de publicar.

  Al moderar, se elimina siempre.

- **Opinión política.** Mitigada por el §4.

Con estas medidas, la plataforma **no busca ni necesita** datos especiales. Los que lleguen sin
pedirse se minimizan al moderar.

### 5.4 Registro de actividades (art. 30)

Ficha preparada en `docs/registro-actividades-tratamiento.md` (GSB-118). El compromiso del equipo
de moderación (medidas del §4) está en `docs/compromiso-equipo-moderacion.md`.
