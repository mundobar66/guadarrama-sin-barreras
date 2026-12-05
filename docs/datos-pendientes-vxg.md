# Datos pendientes de confirmar por VXG (GSB-095)

Lista única de los datos que **solo Vecinos por Guadarrama puede facilitar o decidir**. En la web
aparecen como «pendiente de confirmar por VXG» (componente `PendienteVXG`). **No se ha inventado
ninguno.** Cuando VXG los facilite, se incorporan en `src/config/legal.ts` y en los textos
indicados, con una PR revisada.

| #   | Dato                                                                                     | Dónde aparece           | Quién    | Naturaleza               |
| --- | ---------------------------------------------------------------------------------------- | ----------------------- | -------- | ------------------------ |
| 1   | Forma jurídica de VXG                                                                    | Privacidad, Aviso legal | VXG      | Legal, imprescindible    |
| 2   | NIF                                                                                      | Privacidad, Aviso legal | VXG      | Legal, imprescindible    |
| 3   | Domicilio                                                                                | Privacidad, Aviso legal | VXG      | Legal, imprescindible    |
| 4   | Inscripción en registros públicos (si la hay)                                            | Aviso legal             | VXG      | Legal                    |
| 5   | ¿Existe delegado o delegada de protección de datos?                                      | Privacidad              | VXG      | Legal                    |
| 6   | Base jurídica de la gestión y publicación de incidencias                                 | Privacidad              | VXG      | Legal, imprescindible    |
| 7   | Base jurídica de la protección frente a abusos (huellas seudonimizadas)                  | Privacidad              | VXG      | Legal, imprescindible    |
| 8   | Aprobación del plazo de nombre y correo (propuesta provisional: 365 días tras el cierre) | Privacidad, formulario  | VXG      | Decisión de conservación |
| 9   | Aprobación del plazo de fotos rechazadas (propuesta provisional: 30 días)                | Privacidad              | VXG      | Decisión de conservación |
| 10  | Plazo de las incidencias publicadas, su historial y el registro de acciones del equipo   | Privacidad              | VXG      | Decisión de conservación |
| 11  | Región del centro de datos de Supabase                                                   | Privacidad              | **Work** | Dato técnico (ver abajo) |
| 12  | Contratos de encargo del tratamiento y transferencias internacionales                    | Privacidad              | VXG      | Legal                    |
| 13  | Licencia de los textos, de las fotos aportadas y del código (P-08)                       | Aviso legal             | VXG      | Legal / propiedad        |
| 14  | Canal específico para comunicar problemas de accesibilidad                               | Accesibilidad           | VXG      | Organizativo             |

Mientras tanto, la web usa como contacto el correo ya confirmado: `secretariageneralvxg@gmail.com`
(P-25).

## Estado (GSB-106)

Facilitados por la dirección (documentación de SoftwareLOPD y de la Secretaría General) e
incorporados a la web:

- 1, forma jurídica: partido político;
- 2, NIF;
- 3, domicilio registrado;
- 11, región `eu-central-1` (Fráncfort, Alemania; AWS).

La separación respecto de cualquier actividad electoral, de afiliación o de comunicación política
figura en Privacidad por orden de GSB-106.

**Siguen pendientes:**

- 6 y 7, las bases jurídicas. Mientras falten, **la recepción de incidencias está cerrada** (P-42).
- 5, si hay delegado o delegada de protección de datos;
- 4, la inscripción registral;
- 8–10, los plazos;
- 12, la aplicación contractual del DPA de Supabase;
- 13, las licencias.

VXG ha consultado a su servicio de protección de datos (Consulpyme/SoftwareLOPD).

Nota para esa consulta: al ser el responsable un **partido político**, conviene que valoren:

- si el interés legítimo es la base adecuada;
- el riesgo de que el envío se interprete como dato de opinión política (art. 9 RGPD);
- la separación ya publicada.

Las propuestas de abajo son técnicas y se formularon antes de conocer la forma jurídica.

## Propuestas de base jurídica (GSB-098; decide VXG)

Son **propuestas técnicas razonadas, no asesoramiento jurídico**. Ninguna se ha incorporado a la
web: los textos siguen mostrando «pendiente de confirmar por VXG» hasta que VXG decida. Artículos
del RGPD (Reglamento (UE) 2016/679).

| Tratamiento                                                                                             | Datos                                                                                | Propuesta                                                | Razonamiento                                                                                                                                                                                               | Alternativa                                                                                    |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Gestión** (recibir, moderar y hacer el seguimiento; trasladar al Ayuntamiento)                        | Descripción, ubicación, fotos; nombre y correo solo si se dan                        | Interés legítimo, art. 6.1.f                             | Es la finalidad propia de una entidad vecinal. Los datos personales son mínimos y opcionales, y la persona espera ese uso al enviar. Exige una ponderación documentada y el derecho de oposición (art. 21) | Consentimiento, art. 6.1.a. Es más frágil: retirarlo obligaría a dejar de tratar la incidencia |
| **Publicación** en el mapa                                                                              | Solo el contenido moderado: sin nombre, sin correo, fotos sin personas ni matrículas | Interés legítimo, art. 6.1.f                             | Lo que se publica no debería contener datos personales. La moderación previa obligatoria es la garantía que hace favorable la ponderación                                                                  | Consentimiento específico para publicar                                                        |
| **Contacto** sobre la incidencia                                                                        | Nombre y correo (opcionales)                                                         | Consentimiento, art. 6.1.a (**ya figura así en la web**) | Los campos son voluntarios y se pueden retirar. Es coherente con el texto actual de Privacidad                                                                                                             | —                                                                                              |
| **Prevención de abusos** (huella seudonimizada de envíos y de intentos de seguimiento, un día / 7 días) | Huella derivada de la conexión, sin la IP en claro                                   | Interés legítimo, art. 6.1.f (considerando 49)           | El considerando 49 reconoce como interés legítimo garantizar la seguridad de la red y de la información. Plazos cortos y seudonimización                                                                   | —                                                                                              |

Advertencia relevante para VXG: una incidencia puede revelar **datos de salud** de quien escribe
(por ejemplo, «voy en silla de ruedas»). Son una categoría especial (art. 9), y el art. 6 no basta
para tratarlos. Se propone:

- que el formulario y las normas pidan **describir la barrera, no a la persona**;
- que la moderación elimine esas menciones antes de publicar;
- que VXG valore si hace falta consentimiento explícito (art. 9.2.a) para lo que se conserve sin
  publicar.

## Antes de abrir la recepción real, frente a mejoras posteriores

**Imprescindible antes del lanzamiento** (art. 13 RGPD y art. 10 LSSI). Marcadores
`PendienteVXG` que hay que sustituir:

| Dato                                       | Archivo y línea                                                     | Se rellena en                           |
| ------------------------------------------ | ------------------------------------------------------------------- | --------------------------------------- |
| Forma jurídica (1)                         | `src/app/aviso-legal/page.tsx:19`, `src/app/privacidad/page.tsx:54` | `src/config/legal.ts` → `formaJuridica` |
| NIF (2)                                    | `aviso-legal/page.tsx:20`, `privacidad/page.tsx:55`                 | `legal.ts` → `nif`                      |
| Domicilio (3)                              | `aviso-legal/page.tsx:21`, `privacidad/page.tsx:56`                 | `legal.ts` → `domicilio`                |
| Base jurídica de gestión y publicación (6) | `privacidad/page.tsx:154`                                           | Texto de la página                      |
| Base jurídica frente a abusos (7)          | `privacidad/page.tsx:162`                                           | Texto de la página                      |
| Región de Supabase (11)                    | `privacidad/page.tsx:227`                                           | Texto (dato que Work lee en el panel)   |
| ¿Hay DPD? (5)                              | `privacidad/page.tsx:60`                                            | Texto (basta «No hay» si no lo hay)     |

**Mejoras posteriores, que no bloquean la apertura** (la web ya explica la situación provisional):

- registros (4): `aviso-legal/page.tsx:23`;
- aprobación de plazos (8–10): `privacidad/page.tsx:196, 203, 212`;
- contratos de encargo y transferencias (12): `privacidad/page.tsx:239`;
- licencias (13): `aviso-legal/page.tsx:61`;
- canal de accesibilidad (14): `accesibilidad/page.tsx:46, 48`.

La purga **no se activa** con ninguno de estos cambios: requiere la aprobación expresa de los plazos
(`aprobado_por_vxg`).

## Notas

- **Punto 11.** Lo puede leer Work en el panel de Supabase del proyecto `gfijpxokvfbekuqxyjgm`
  (_Project Settings → General → Region_), sin cambiar nada.
- **Puntos 8–10.** Mientras VXG no los apruebe (`aprobado_por_vxg = false`):
  - la purga diaria no borra contactos ni fotos;
  - los textos públicos dicen que el borrado automático **aún no está activo** y explican cómo
    pedir la supresión por correo.

  No se activa la purga ni se aprueba ningún plazo sin una decisión expresa.

- **Puntos 12 y 13.** Supabase y GitHub ofrecen acuerdos de tratamiento estándar. La decisión de
  aceptarlos y documentarlos corresponde a VXG.
- **Imprescindibles antes de declarar la plataforma operativa:** 1–3 (identificación del
  responsable) y 6–7 (bases jurídicas). Lo exigen los artículos 13 y 14 del RGPD. Es una valoración
  técnica, no un asesoramiento jurídico; conviene que VXG la confirme.
