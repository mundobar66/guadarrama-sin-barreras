# ADR-0009 · Esquema privado `gsb`, API `api` y escritura solo mediante funciones

- **Estado:** Propuesta (F1, pendiente de revisión) · **Fecha:** 03/12/2026

## Contexto

Supabase expone por REST las tablas de los esquemas configurados. Con RLS como única barrera, un
error en una política podría permitir escrituras o lecturas no deseadas.

## Decisión

- Tablas en el esquema `gsb`, que **no se expone**. Solo se expone `api`, con funciones RPC.
- `anon` y `authenticated` no tienen privilegios de INSERT, UPDATE, DELETE ni TRUNCATE sobre ninguna tabla.
- Todas las escrituras pasan por funciones `SECURITY DEFINER` con `set search_path = ''`. Esas
  funciones validan permisos y escriben el historial y la auditoría en la misma transacción.
- RLS sigue activado en todas las tablas (defensa en profundidad) y regula las lecturas directas del equipo.

## Consecuencias

- Al crear el proyecto hay que añadir `api` a _Exposed schemas_.
- La web usará `supabase.schema('api').rpc(...)`.
- Hay pruebas que comprueban que ninguna función es ejecutable por PUBLIC y que todas fijan `search_path`.
