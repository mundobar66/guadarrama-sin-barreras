# ADR-0012 · Historial encadenado y auditoría de solo inserción

- **Estado:** Propuesta (F1, pendiente de revisión) · **Fecha:** 03/12/2026

## Decisión

- `historial_estados`, `auditoria`, `actuaciones` y `comprobaciones` son de **solo inserción**:
  hay disparadores que impiden UPDATE, DELETE y TRUNCATE.
- Cada registro del historial incluye el hash del anterior (cadena SHA-256).
  `api.verificar_historial` detecta cualquier alteración hecha por alguien con acceso de
  propietario que haya desactivado los disparadores.
- El paso a «solucionada» exige una comprobación `resuelta` registrada después de la última reapertura.
- Las actuaciones del Ayuntamiento exigen una acreditación (documento o referencia). En la API
  pública se marcan como `acreditada`.

## Consecuencias

Las correcciones se hacen añadiendo registros nuevos, nunca editando los existentes.
