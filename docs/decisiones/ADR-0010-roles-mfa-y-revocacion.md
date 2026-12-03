# ADR-0010 · Roles separados, MFA obligatorio y revocación inmediata

- **Estado:** Propuesta (F1, pendiente de revisión) · **Fecha:** 03/12/2026

## Decisión

- Hay dos roles: `moderador` (moderación, estados, actuaciones, comprobaciones y contacto auditado)
  y `administrador` (además, gestiona roles y configuración).
- El rol se guarda en `gsb.miembros_equipo` y se consulta **en cada llamada**. No se usan claims
  personalizados del JWT, que podrían quedarse obsoletos tras una revocación.
- Toda operación del equipo exige `aal = 'aal2'` (MFA verificado en Supabase Auth).
- Nadie puede modificar su propio rol.

## Consecuencias

La revocación es efectiva de inmediato (está probado con el mismo token antes y después). Cada
llamada hace una consulta indexada por clave primaria, con un coste insignificante.
