# Ponderación del interés legítimo y requisitos de protección de datos (GSB-116, aprobada en VXG-GSB-001)

**Responsable del tratamiento:** Vecinos por Guadarrama (VXG), partido político, NIF G88307038.

> **Aprobada por VXG el 06/12/2026** (VXG-GSB-001, `docs/acuerdos-vxg/VXG-GSB-001.md`).
>
> - VXG aprueba las conclusiones del §1 (gestión y publicación), del §2 (prevención de abusos) y
>   del §3 (consentimiento para el contacto), la separación del §4 y los plazos del §5.1.
> - Es una **aprobación interna de VXG** como responsable. **No es una validación jurídica
>   externa**: la revisión de SoftwareLOPD sigue aplazada (GSB-110) y no consta realizada.
> - Este documento no es asesoramiento jurídico.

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
    UE: hay acceso de soporte de Supabase desde EE. UU. y registros técnicos de GitHub (EE. UU.) y
    de OpenStreetMap (Reino Unido). Las copias de seguridad están suspendidas (GSB-131). Ver la
    ficha del RAT, §1 y §2.
- **Riesgo específico de partido político.** El hecho de enviar podría interpretarse como afinidad
  política (art. 9). Se mitiga con la separación del §4 y con el aviso «comunicar una incidencia
  no supone afiliación ni apoyo a ninguna opción política».

**Conclusión, aprobada por VXG el 06/12/2026 (VXG-GSB-001, decisión 1):** el interés legítimo
prevalece, con las garantías indicadas. Texto: `BASES_JURIDICAS_PROPUESTAS.gestion` en
`src/config/legal.ts`.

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

**Conclusión, aprobada por VXG el 06/12/2026 (VXG-GSB-001, decisión 2):** el interés legítimo
prevalece. Texto: `BASES_JURIDICAS_PROPUESTAS.abusos`.

## 3. Datos de contacto voluntarios: consentimiento (art. 6.1.a), revisado

| Requisito del consentimiento | Situación (verificada en el código)                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Libre                        | El correo es opcional; la incidencia se envía igual sin él                                                                                          |
| Específico                   | Casilla propia: «Consiento que se guarde mi correo para contactarme sobre esta incidencia»                                                          |
| Inequívoco                   | La casilla no está marcada de antemano. El servidor rechaza guardar el contacto sin ella (función `enviar-incidencia` y `gsb.registrar_incidencia`) |
| Informado                    | Ayuda junto a la casilla y página de Privacidad                                                                                                     |
| Revocable                    | Por correo a `secretariageneralvxg@gmail.com`. Se registra `consentimiento_en`                                                                      |
| Acceso restringido           | Solo moderación con TOTP, mediante `api.ver_contacto`, con auditoría de cada consulta y límite por hora                                             |

Correcto. **Aprobado por VXG el 06/12/2026 (VXG-GSB-001, decisión 3)**, con el plazo del §5.1.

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

**Medidas organizativas, asumidas por VXG el 06/12/2026 (VXG-GSB-001, decisiones 4, 5 y 6):**

1. Las cuentas de moderación son personales y solo para esta plataforma.
2. Está prohibido copiar contactos a otras herramientas de VXG, como listas de correo, CRM o
   grupos de mensajería.
3. Para contestar, se usa el buzón de Secretaría General (`secretariageneralvxg@gmail.com`), sin
   incorporar las direcciones a ninguna lista.
4. Cada persona del equipo firma el compromiso individual
   (`docs/acuerdos-vxg/compromiso-individual-moderacion.md`) antes de recibir su cuenta.
5. Queda prohibido usar los datos para captación o campañas políticas.

## 5. Otros requisitos esenciales

### 5.1 Conservación

**Plazos aprobados por VXG el 06/12/2026 (VXG-GSB-001, decisión 8), sujetos a revisión.** La
tabla completa está en `docs/acuerdos-vxg/VXG-GSB-001.md` §2. Entre ellos:

- contactos: 365 días tras el cierre;
- fotos rechazadas: 30 días;
- incidencias rechazadas o duplicadas: 365 días;
- auditoría: 3 años;
- envíos: un día.

**La purga sigue desactivada.** Activarla (`aprobado_por_vxg`) es una operación aparte y
autorizada. La web informa de los plazos aprobados y de que el borrado automático aún no está
activo.

### 5.2 Encargados del tratamiento

| Proveedor                                                    | Tratamiento                                                                        | Situación                                                                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase (base de datos, almacenamiento, funciones, cuentas) | Todos los datos; alojamiento en la región UE (eu-central-1), soporte desde EE. UU. | **DPA incorporado a sus condiciones de servicio (GSB-129).** Falta anotar la entidad contractual y la versión (imprescindible, art. 28) |
| GitHub (Pages)                                               | Registros técnicos del servidor web. Copias de seguridad **suspendidas** (GSB-131) | DPA no acreditado para la cuenta personal (GSB-129). Sin copias, GitHub no recibe datos de la plataforma                                |
| OpenStreetMap                                                | IP del navegador al cargar las teselas                                             | Informado en Privacidad                                                                                                                 |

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

Ficha en `docs/registro-actividades-tratamiento.md` (GSB-118). **VXG aprobó su incorporación a su
Registro de Actividades el 06/12/2026 (VXG-GSB-001, decisión 7)**; queda pendiente la constancia de
que se ha incorporado. El compromiso individual del equipo está en
`docs/acuerdos-vxg/compromiso-individual-moderacion.md`.
