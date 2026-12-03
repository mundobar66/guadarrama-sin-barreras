-- BLOQUE 6 de 11 · Migración 2 (20261203100100_incidencias.sql), parte 4 de 4
begin;

create or replace function gsb.registrar_incidencia(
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
  v_id uuid;
  v_codigo_publico text;
  v_codigo text;
  v_categorias smallint[];
begin
  select array_agg(c.id) into v_categorias
  from gsb.categorias c
  where c.slug = any (p_categorias) and c.activa;

  if coalesce(cardinality(v_categorias), 0) = 0
     or cardinality(v_categorias) <> (select count(distinct s) from unnest(p_categorias) s) then
    raise exception 'Hay que indicar al menos una categoría válida y activa' using errcode = 'check_violation';
  end if;

  if (p_contacto_email is not null or p_contacto_telefono is not null) and not coalesce(p_consentimiento, false) then
    raise exception 'Para guardar datos de contacto es necesario el consentimiento expreso'
      using errcode = 'check_violation';
  end if;

  v_codigo := gsb.generar_codigo_seguimiento();
  v_codigo_publico := gsb.siguiente_codigo_publico();

  insert into gsb.incidencias (
    codigo_publico, codigo_seguimiento_hash, titulo, descripcion, lat, lng,
    referencia_lugar, perfiles_afectados, foto_no_aportada, motivo_sin_foto
  ) values (
    v_codigo_publico, gsb.hash_codigo_seguimiento(v_codigo), btrim(p_titulo), btrim(p_descripcion),
    p_lat, p_lng, nullif(btrim(p_referencia_lugar), ''), coalesce(p_perfiles, '{}'),
    coalesce(p_foto_no_aportada, false), nullif(btrim(p_motivo_sin_foto), '')
  ) returning id into v_id;

  insert into gsb.incidencia_categorias (incidencia_id, categoria_id)
  select v_id, unnest(v_categorias);

  if p_contacto_email is not null or p_contacto_telefono is not null then
    insert into gsb.contactos (incidencia_id, nombre, email, telefono, consentimiento_en)
    values (v_id, nullif(btrim(p_contacto_nombre), ''), nullif(btrim(p_contacto_email), ''),
            nullif(btrim(p_contacto_telefono), ''), now());
  end if;

  return query select v_id, v_codigo_publico, gsb.formatear_codigo_seguimiento(v_codigo);
end
$$;

create or replace function gsb.registrar_foto(
  p_incidencia uuid, p_ruta_cuarentena text, p_tipo gsb.tipo_foto default 'antes'
) returns uuid
language sql security definer set search_path = '' as $$
  insert into gsb.fotos (incidencia_id, tipo, ruta_cuarentena)
  values (p_incidencia, p_tipo, p_ruta_cuarentena)
  returning id
$$;

create or replace function gsb.marcar_foto_procesada(p_foto uuid, p_ruta_publica text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update gsb.fotos set procesada_en = now(), ruta_publica = p_ruta_publica
  where id = p_foto and estado_moderacion = 'pendiente';
  if not found then
    raise exception 'Foto inexistente o ya moderada' using errcode = 'no_data_found';
  end if;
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

  return v_resultado;
end
$$;

create policy categorias_lectura_equipo on gsb.categorias
  for select to authenticated using (gsb.es_moderador());

create policy incidencias_lectura_equipo on gsb.incidencias
  for select to authenticated using (gsb.es_moderador());

create policy incidencia_categorias_lectura_equipo on gsb.incidencia_categorias
  for select to authenticated using (gsb.es_moderador());

create policy fotos_lectura_equipo on gsb.fotos
  for select to authenticated using (gsb.es_moderador());

create policy actuaciones_lectura_equipo on gsb.actuaciones
  for select to authenticated using (gsb.es_moderador());

create policy comprobaciones_lectura_equipo on gsb.comprobaciones
  for select to authenticated using (gsb.es_moderador());

create policy historial_lectura_equipo on gsb.historial_estados
  for select to authenticated using (gsb.es_moderador());

grant select on gsb.categorias, gsb.incidencia_categorias, gsb.fotos, gsb.actuaciones,
  gsb.comprobaciones, gsb.historial_estados to authenticated;

grant select (id, codigo_publico, titulo, descripcion, lat, lng, referencia_lugar,
  perfiles_afectados, foto_no_aportada, motivo_sin_foto, estado, gravedad, duplicada_de,
  nota_publica, nota_interna, creada_en, actualizada_en, publicada_en, solucionada_en, cerrada_en)
  on gsb.incidencias to authenticated;

grant execute on function
  gsb.registrar_incidencia(text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  gsb.registrar_foto(uuid, text, gsb.tipo_foto),
  gsb.marcar_foto_procesada(uuid, text),
  gsb.purgar_datos_caducados()
  to service_role;

commit;
select 'Bloque 6 de 11 aplicado correctamente' as resultado;
