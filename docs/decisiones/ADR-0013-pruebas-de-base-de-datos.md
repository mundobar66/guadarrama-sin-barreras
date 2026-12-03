# ADR-0013 · Pruebas de seguridad con PostgreSQL local y simulación de Supabase

- **Estado:** Propuesta (F1, pendiente de revisión) · **Fecha:** 03/12/2026

## Contexto

F1 no autoriza crear el proyecto real de Supabase ni usar servicios de pago.

## Decisión

- `supabase/pruebas/entorno-supabase.sql` reproduce lo que las migraciones necesitan de Supabase:
  los roles `anon`, `authenticated` y `service_role`, `auth.jwt()`, `auth.uid()` y `storage.*`.
- Las pruebas (Vitest + `pg`) cambian de rol con `set local role` y simulan los claims del JWT con
  `request.jwt.claims`, igual que PostgREST. Cada prueba se ejecuta en una transacción que se
  deshace al terminar.
- En CI se prueba con **PostgreSQL 15 y 17**. En local se usa la versión disponible (16).

## Consecuencias

Antes de publicar habrá que repetir una batería mínima contra Supabase real (riesgo residual 5 de
`docs/seguridad.md`).
