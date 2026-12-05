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
