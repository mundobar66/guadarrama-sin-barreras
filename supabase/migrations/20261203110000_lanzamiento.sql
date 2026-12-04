-- =============================================================================
-- Guadarrama sin barreras · Migración 5 · Lanzamiento (GSB-012-URG)
--
-- 1. Puente del servidor: funciones `api.servidor_*` que solo puede ejecutar
--    service_role (Edge Functions). El esquema `gsb` no se expone en la API, así
--    que estas envolturas son la única vía de las Edge Functions hacia él.
-- 2. Límite de envíos de incidencias por cliente (IP seudonimizada con sal) y
--    global, contra el abuso del formulario sin registro.
-- 3. Funciones de moderación que faltaban para el panel:
--      api.fotos_moderacion  · fotos (también en cuarentena) de una incidencia
--      api.marcar_sin_foto   · publicar sin foto si todas se rechazan
-- =============================================================================

insert into gsb.configuracion (clave, valor, descripcion) values
  ('envios_max_por_cliente_hora', '5',
   'Incidencias que puede enviar un mismo cliente (IP seudonimizada) por hora.'),
  ('envios_max_globales_hora', '300',
   'Incidencias que se aceptan por hora entre todos los clientes. Freno ante envíos masivos.')
on conflict (clave) do nothing;

-- -----------------------------------------------------------------------------
-- Registro de envíos recientes (solo claves seudonimizadas, nunca la IP)
-- -----------------------------------------------------------------------------
create table gsb.envios_recientes (
  id bigint generated always as identity primary key,
  clave_cliente bytea not null check (length(clave_cliente) = 32),
  creado_en timestamptz not null default now()
);
alter table gsb.envios_recientes enable row level security;
create index envios_recientes_cliente on gsb.envios_recientes (clave_cliente, creado_en);
create index envios_recientes_fecha on gsb.envios_recientes (creado_en);

create or replace function gsb.clave_cliente(p_cliente text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.digest(
    convert_to((gsb.config('sal_seudonimizacion') #>> '{}') || coalesce(nullif(btrim(p_cliente), ''), 'sin-cabecera'), 'UTF8'),
    'sha256')
$$;

-- -----------------------------------------------------------------------------
-- 1. Puente del servidor
-- -----------------------------------------------------------------------------
create or replace function api.servidor_registrar_incidencia(
  p_cliente text,
  p_titulo text,
  p_descripcion text,
  p_lat numeric,
  p_lng numeric,
  p_categorias text[],
  p_perfiles gsb.perfil_accesibilidad[] default '{}',
  p_referencia_lugar text default null,
  p_foto_no_aportada boolean default false,
  p_motivo_sin_foto text default null,
  p_contacto_nombre text default null,
  p_contacto_email text default null,
  p_contacto_telefono text default null,
  p_consentimiento boolean default false
) returns table (incidencia_id uuid, codigo_publico text, codigo_seguimiento text)
language plpgsql security definer set search_path = '' as $$
declare
  v_clave bytea := gsb.clave_cliente(p_cliente);
begin
  -- Limpieza oportunista: el registro solo sirve para la ventana de una hora.
  delete from gsb.envios_recientes where creado_en < now() - interval '1 day';

  if (select count(*) from gsb.envios_recientes
      where clave_cliente = v_clave and creado_en > now() - interval '1 hour')
       >= (gsb.config('envios_max_por_cliente_hora'))::integer
     or (select count(*) from gsb.envios_recientes where creado_en > now() - interval '1 hour')
       >= (gsb.config('envios_max_globales_hora'))::integer then
    raise exception 'Se han recibido demasiados envíos. Inténtalo de nuevo más tarde.' using errcode = 'GS429';
  end if;

  insert into gsb.envios_recientes (clave_cliente) values (v_clave);

  return query select * from gsb.registrar_incidencia(
    p_titulo, p_descripcion, p_lat, p_lng, p_categorias, p_perfiles, p_referencia_lugar,
    p_foto_no_aportada, p_motivo_sin_foto, p_contacto_nombre, p_contacto_email,
    p_contacto_telefono, p_consentimiento);
end
$$;

-- Solo se pueden añadir fotos a incidencias recién recibidas y aún sin revisar.
create or replace function api.servidor_registrar_foto(p_incidencia uuid, p_ruta_cuarentena text)
returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from gsb.incidencias
  where id = p_incidencia and estado = 'pendiente_revision' and creada_en > now() - interval '1 hour';
  if not found then
    raise exception 'La incidencia no admite fotografías' using errcode = 'check_violation';
  end if;
  return gsb.registrar_foto(p_incidencia, p_ruta_cuarentena, 'antes');
end
$$;

-- Datos de una foto pendiente que la Edge Function de moderación necesita para copiarla.
create or replace function api.servidor_foto_pendiente(p_foto uuid)
returns table (incidencia_id uuid, ruta_cuarentena text)
language sql stable security definer set search_path = '' as $$
  select f.incidencia_id, f.ruta_cuarentena from gsb.fotos f
  where f.id = p_foto and f.estado_moderacion = 'pendiente'
$$;

create or replace function api.servidor_marcar_foto_procesada(p_foto uuid, p_ruta_publica text)
returns void
language sql security definer set search_path = '' as $$
  select gsb.marcar_foto_procesada(p_foto, p_ruta_publica)
$$;

-- -----------------------------------------------------------------------------
-- 3. Moderación
-- -----------------------------------------------------------------------------
create or replace function api.fotos_moderacion(p_incidencia uuid)
returns table (
  id uuid, tipo text, estado_moderacion text, ruta_cuarentena text, ruta_publica text,
  texto_alternativo text, motivo_rechazo text, subida_en timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  return query
    select f.id, f.tipo::text, f.estado_moderacion::text, f.ruta_cuarentena, f.ruta_publica,
           f.texto_alternativo, f.motivo_rechazo, f.subida_en
    from gsb.fotos f
    where f.incidencia_id = p_incidencia
    order by f.subida_en, f.id;
end
$$;

-- Permite publicar una incidencia cuyas fotos se han rechazado todas (o que no las tenía).
create or replace function api.marcar_sin_foto(p_incidencia uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Hay que indicar el motivo' using errcode = 'check_violation';
  end if;
  update gsb.incidencias
  set foto_no_aportada = true, motivo_sin_foto = btrim(p_motivo)
  where id = p_incidencia and estado = 'pendiente_revision';
  if not found then
    raise exception 'Incidencia inexistente o ya revisada' using errcode = 'no_data_found';
  end if;
  perform gsb.auditar('marcar_sin_foto', 'incidencia', p_incidencia::text,
    jsonb_build_object('motivo', btrim(p_motivo)));
end
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function
  gsb.clave_cliente(text),
  api.servidor_registrar_incidencia(text, text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  api.servidor_registrar_foto(uuid, text),
  api.servidor_foto_pendiente(uuid),
  api.servidor_marcar_foto_procesada(uuid, text),
  api.fotos_moderacion(uuid),
  api.marcar_sin_foto(uuid, text)
  from public, anon, authenticated;

grant execute on function
  api.servidor_registrar_incidencia(text, text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  api.servidor_registrar_foto(uuid, text),
  api.servidor_foto_pendiente(uuid),
  api.servidor_marcar_foto_procesada(uuid, text)
  to service_role;

grant execute on function
  api.fotos_moderacion(uuid),
  api.marcar_sin_foto(uuid, text)
  to authenticated;
