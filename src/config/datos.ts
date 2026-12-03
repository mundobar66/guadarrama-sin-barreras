/**
 * Conexión con la API pública de datos (Supabase, esquema `api`, ver ADR-0009 y ADR-0015).
 *
 * Ambos valores son PÚBLICOS por diseño (la clave `anon` solo permite lo que autorizan las
 * funciones del esquema `api`). Nunca se usa aquí la clave `service_role`.
 *
 * Mientras no exista el proyecto real de Supabase (P-12) no se definen, y la web muestra el
 * mapa sin incidencias y un aviso. Las pruebas e2e usan un dominio `.invalid` interceptado.
 */
const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const claveAnonima = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

export const conexionDatos = {
  url,
  claveAnonima,
  configurada: /^https:\/\/[a-z0-9.-]+$/i.test(url) && claveAnonima.length > 0,
} as const;
