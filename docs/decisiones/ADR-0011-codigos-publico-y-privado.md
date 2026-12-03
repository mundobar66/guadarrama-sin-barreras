# ADR-0011 · Código público secuencial y código privado aleatorio guardado como hash

- **Estado:** Propuesta (F1, pendiente de revisión) · **Fecha:** 03/12/2026

## Decisión

- **Código público** `GSB-AAAA-NNNNNN`: es legible y secuencial por año. Se genera con un contador
  atómico (`insert … on conflict do update … returning`), seguro con peticiones simultáneas.
  **No es una credencial.**
- **Código privado:** 128 bits de `gen_random_bytes`, codificados en base32 de Crockford (26
  caracteres, sin caracteres ambiguos y con normalización de O/I/L). Se muestra **una sola vez**.
  En la base de datos se guarda solo su **SHA-256**. No se necesita sal ni un hash lento, porque la
  entrada ya tiene 128 bits de entropía.
- La consulta de seguimiento tiene límites por cliente y globales (ver `docs/seguridad.md`).

## Consecuencias

Si se pierde el código privado, no se puede recuperar; habría que contactar con VXG.
