# ADR-0014 · Plazos de conservación configurables y purgado condicionado a la aprobación de VXG

- **Estado:** Propuesta (F1, pendiente de revisión) · **Fecha:** 03/12/2026

## Decisión

- Los plazos se guardan en `gsb.configuracion` con un indicador `aprobado_por_vxg`.
- El purgado automático **no elimina** contactos ni fotos mientras su plazo no esté aprobado. Así
  se evita borrar datos con un plazo que nadie ha decidido.
- Los registros técnicos de intentos de seguimiento se purgan siempre a los 7 días (minimización).

## Consecuencias

Mientras VXG no apruebe los plazos, los contactos se conservan. Es un pendiente de VXG.
