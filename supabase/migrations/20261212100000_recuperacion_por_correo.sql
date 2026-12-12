-- =============================================================================
-- Recuperación de incidencias por correo electrónico (GSB-219, ADR-0025)
--
-- Quien dejó su correo al comunicar una o varias incidencias puede pedir un enlace
-- temporal para ver su estado, sin cuenta y sin el código privado.
--
-- Garantías:
--   * La respuesta pública es siempre la misma: estas funciones solo las llama la
--     función del servidor `recuperar-incidencias` (service_role), que contesta de forma
--     genérica exista o no el correo.
--   * No se guarda ni se envía ningún código privado: el enlace lleva un testigo aleatorio
--     de 256 bits del que solo se conserva el resumen SHA-256; caduca a los 30 minutos.
--   * No se guarda el correo en estas tablas: solo un resumen con sal.
--   * Límites por cliente (IP seudonimizada), por correo y globales. El límite por correo
--     se aplica exista o no, y en silencio, para no revelar nada.
--   * Los registros se borran solos al cabo de un día (limpieza en cada llamada).
--   * No altera el seguimiento con el código privado.
--   * Funcionalidad DESACTIVADA mientras no exista el secreto GSB_RECUPERACION=activada
--     en la función del servidor y la variable pública de la web.
-- =============================================================================

insert into gsb.configuracion (clave, valor, descripcion) values
  ('recuperacion_validez_minutos', '30',
   'Minutos de validez del enlace de recuperación de incidencias enviado por correo.'),
  ('recuperacion_max_por_cliente_hora', '5',
   'Solicitudes de recuperación por cliente (IP seudonimizada) y hora.'),
  ('recuperacion_max_por_correo_hora', '3',
   'Enlaces de recuperación que se envían como máximo a un mismo correo por hora.'),
  ('recuperacion_max_globales_hora', '100',
   'Solicitudes de recuperación por hora entre todos los clientes (freno ante abusos).'),
  ('recuperacion_max_consultas_fallidas_hora', '20',
   'Consultas con enlace no válido o caducado por cliente y hora.')
on conflict (clave) do nothing;

create table gsb.recuperaciones (
  id uuid primary key default gen_random_uuid(),
  email_hash bytea not null,
  token_hash bytea not null unique,
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  usado_en timestamptz
);
create index recuperaciones_email_hash_idx on gsb.recuperaciones (email_hash);
alter table gsb.recuperaciones enable row level security;

create table gsb.solicitudes_recuperacion (
  id bigint generated always as identity primary key,
  clave bytea not null,
  tipo text not null check (tipo in ('cliente', 'correo', 'consulta_fallida')),
  creado_en timestamptz not null default now()
);
create index solicitudes_recuperacion_clave_idx on gsb.solicitudes_recuperacion (tipo, clave, creado_en);
alter table gsb.solicitudes_recuperacion enable row level security;

revoke all on gsb.recuperaciones, gsb.solicitudes_recuperacion from public, anon, authenticated;

-- Resumen con sal de un correo normalizado (minúsculas y sin espacios).
create or replace function gsb.hash_correo(p_email text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.digest(
    convert_to((gsb.config('sal_seudonimizacion') #>> '{}') || 'correo:' || lower(btrim(p_email)), 'UTF8'),
    'sha256')
$$;
revoke all on function gsb.hash_correo(text) from public, anon, authenticated;

-- Solicitud de enlace. Devuelve el testigo (solo para enviarlo por correo) o NULL si no
-- procede enviar nada. Lanza GS429 si se superan los límites del cliente o globales.
create or replace function api.servidor_solicitar_recuperacion(p_email text, p_cliente text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_cliente bytea := gsb.clave_cliente(p_cliente);
  v_correo bytea;
  v_testigo text;
begin
  perform pg_advisory_xact_lock(hashtext('gsb.solicitudes_recuperacion'));

  delete from gsb.solicitudes_recuperacion where creado_en < now() - interval '1 day';
  delete from gsb.recuperaciones where caduca_en < now() - interval '1 day';

  if (select count(*) from gsb.solicitudes_recuperacion
      where tipo = 'cliente' and clave = v_cliente and creado_en > now() - interval '1 hour')
       >= (gsb.config('recuperacion_max_por_cliente_hora'))::integer
     or (select count(*) from gsb.solicitudes_recuperacion
         where tipo = 'cliente' and creado_en > now() - interval '1 hour')
       >= (gsb.config('recuperacion_max_globales_hora'))::integer then
    raise exception 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.' using errcode = 'GS429';
  end if;
  insert into gsb.solicitudes_recuperacion (clave, tipo) values (v_cliente, 'cliente');

  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return null;
  end if;

  v_correo := gsb.hash_correo(v_email);
  -- Límite por correo: se cuenta exista o no, y se aplica en silencio.
  if (select count(*) from gsb.solicitudes_recuperacion
      where tipo = 'correo' and clave = v_correo and creado_en > now() - interval '1 hour')
       >= (gsb.config('recuperacion_max_por_correo_hora'))::integer then
    return null;
  end if;
  insert into gsb.solicitudes_recuperacion (clave, tipo) values (v_correo, 'correo');

  if not exists (select 1 from gsb.contactos c
                 where c.email is not null and lower(btrim(c.email)) = v_email) then
    return null;
  end if;

  -- Un solo enlace vigente por correo: el nuevo invalida los anteriores.
  delete from gsb.recuperaciones where email_hash = v_correo;
  v_testigo := encode(extensions.gen_random_bytes(32), 'hex');
  insert into gsb.recuperaciones (email_hash, token_hash, caduca_en)
  values (v_correo, extensions.digest(v_testigo, 'sha256'),
          now() + make_interval(mins => (gsb.config('recuperacion_validez_minutos'))::integer));
  return v_testigo;
end
$$;

-- Consulta con el testigo del enlace: estado de TODAS las incidencias de ese correo.
-- Nunca devuelve códigos privados ni datos de contacto.
create or replace function api.servidor_consultar_recuperacion(p_testigo text, p_cliente text)
returns table (codigo_publico text, estado text, recibida_en timestamptz,
               actualizada_en timestamptz, visible_en_el_mapa boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cliente bytea := gsb.clave_cliente(p_cliente);
  v_recuperacion gsb.recuperaciones;
begin
  if (select count(*) from gsb.solicitudes_recuperacion
      where tipo = 'consulta_fallida' and clave = v_cliente and creado_en > now() - interval '1 hour')
       >= (gsb.config('recuperacion_max_consultas_fallidas_hora'))::integer then
    raise exception 'Demasiados intentos. Inténtalo de nuevo más tarde.' using errcode = 'GS429';
  end if;

  select * into v_recuperacion from gsb.recuperaciones r
  where p_testigo ~ '^[0-9a-f]{64}$'
    and r.token_hash = extensions.digest(p_testigo, 'sha256')
    and r.caduca_en > now();

  if v_recuperacion.id is null then
    insert into gsb.solicitudes_recuperacion (clave, tipo) values (v_cliente, 'consulta_fallida');
    return;
  end if;

  update gsb.recuperaciones set usado_en = coalesce(usado_en, now()) where id = v_recuperacion.id;

  return query
    select i.codigo_publico, i.estado::text, i.creada_en, i.actualizada_en,
           i.estado = any (gsb.estados_publicos())
    from gsb.incidencias i
    join gsb.contactos c on c.incidencia_id = i.id
    where c.email is not null and gsb.hash_correo(c.email) = v_recuperacion.email_hash
    order by i.creada_en desc;
end
$$;

revoke all on function api.servidor_solicitar_recuperacion(text, text) from public, anon, authenticated;
revoke all on function api.servidor_consultar_recuperacion(text, text) from public, anon, authenticated;
grant execute on function api.servidor_solicitar_recuperacion(text, text) to service_role;
grant execute on function api.servidor_consultar_recuperacion(text, text) to service_role;
