-- =============================================================================
-- Guadarrama sin barreras · Revisión técnica de la PR #5 (GSB-025)
--   · marcar_sin_foto: no se puede marcar «sin foto» si quedan fotos pendientes.
--   · servidor_registrar_incidencia: límite de envíos serializado (sin carreras).
--   · purgar_datos_caducados: también borra la huella de envíos de más de un día.
--   · P-24: purga diaria programada con pg_cron (donde esté disponible).
-- create or replace conserva los privilegios existentes.
-- =============================================================================

create or replace function api.marcar_sin_foto(p_incidencia uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Hay que indicar el motivo' using errcode = 'check_violation';
  end if;
  if exists (select 1 from gsb.fotos
             where incidencia_id = p_incidencia and estado_moderacion = 'pendiente') then
    raise exception 'Quedan fotografías pendientes de moderar' using errcode = 'check_violation';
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
  -- Serializa los envíos: sin este bloqueo, peticiones simultáneas leerían el mismo recuento
  -- y superarían el límite (revisión de la PR #5). El volumen máximo es de 300 por hora.
  perform pg_advisory_xact_lock(hashtext('gsb.envios_recientes'));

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

create or replace function gsb.purgar_datos_caducados() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb := '{}';
  v_n integer;
  v_cfg record;
begin
  select valor, aprobado_por_vxg into v_cfg from gsb.configuracion where clave = 'conservacion_contactos_dias';
  if v_cfg.aprobado_por_vxg then
    delete from gsb.contactos c using gsb.incidencias i
    where c.incidencia_id = i.id and i.cerrada_en is not null
      and i.cerrada_en < now() - make_interval(days => (v_cfg.valor)::integer);
    get diagnostics v_n = row_count;
    v_resultado := v_resultado || jsonb_build_object('contactos', v_n);
  else
    v_resultado := v_resultado || jsonb_build_object('contactos', 'plazo pendiente de aprobación');
  end if;

  select valor, aprobado_por_vxg into v_cfg from gsb.configuracion where clave = 'conservacion_fotos_rechazadas_dias';
  if v_cfg.aprobado_por_vxg then
    delete from gsb.fotos f
    where f.estado_moderacion = 'rechazada'
      and f.moderada_en < now() - make_interval(days => (v_cfg.valor)::integer)
      and not exists (select 1 from gsb.comprobaciones c where c.foto_id = f.id);
    get diagnostics v_n = row_count;
    v_resultado := v_resultado || jsonb_build_object('fotos_rechazadas', v_n);
  else
    v_resultado := v_resultado || jsonb_build_object('fotos_rechazadas', 'plazo pendiente de aprobación');
  end if;

  delete from gsb.intentos_seguimiento
  where creado_en < now() - make_interval(days => (gsb.config('conservacion_intentos_seguimiento_dias'))::integer);
  get diagnostics v_n = row_count;
  v_resultado := v_resultado || jsonb_build_object('intentos_seguimiento', v_n);

  -- Huella seudonimizada de los envíos: solo sirve para el límite por hora (1 día como máximo).
  delete from gsb.envios_recientes where creado_en < now() - interval '1 day';
  get diagnostics v_n = row_count;
  v_resultado := v_resultado || jsonb_build_object('envios_recientes', v_n);

  return v_resultado;
end
$$;


-- -----------------------------------------------------------------------------
-- P-24 · Purga diaria (03:17 UTC) de los datos caducados: contactos y fotos rechazadas
-- (según gsb.configuracion y solo si VXG ha aprobado el plazo), intentos de seguimiento
-- y huella de envíos.
-- Solo donde pg_cron está disponible (Supabase); en PostgreSQL local no se programa.
-- -----------------------------------------------------------------------------
do $$
begin
  -- pg_cron solo puede instalarse en la base indicada por cron.database_name
  -- (en Supabase, «postgres»); en cualquier otra base se omite.
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and coalesce(current_setting('cron.database_name', true), 'postgres') = current_database() then
    create extension if not exists pg_cron;
    perform cron.schedule('gsb-purga-diaria', '17 3 * * *',
      'select gsb.purgar_datos_caducados()');
  end if;
end
$$;
