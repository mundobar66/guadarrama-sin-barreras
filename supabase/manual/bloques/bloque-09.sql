-- BLOQUE 9 de 11 · Migración 4 (20261203100300_api.sql), parte 2 de 3
begin;

create or replace function api.bandeja_moderacion(
  p_estado text default 'pendiente_revision',
  p_limite integer default 50,
  p_desplazamiento integer default 0
) returns table (
  id uuid, codigo_publico text, titulo text, descripcion text, lat numeric, lng numeric,
  referencia_lugar text, estado text, categorias text[], perfiles_afectados text[],
  foto_no_aportada boolean, motivo_sin_foto text, fotos_pendientes integer,
  creada_en timestamptz, actualizada_en timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  return query
    select i.id, i.codigo_publico, i.titulo, i.descripcion, i.lat, i.lng, i.referencia_lugar,
           i.estado::text,
           array(select c.slug from gsb.incidencia_categorias ic
                 join gsb.categorias c on c.id = ic.categoria_id
                 where ic.incidencia_id = i.id order by c.orden),
           i.perfiles_afectados::text[], i.foto_no_aportada, i.motivo_sin_foto,
           (select count(*)::integer from gsb.fotos f
            where f.incidencia_id = i.id and f.estado_moderacion = 'pendiente'),
           i.creada_en, i.actualizada_en
    from gsb.incidencias i
    where i.estado::text = coalesce(p_estado, 'pendiente_revision')
    order by i.creada_en
    limit least(greatest(coalesce(p_limite, 50), 1), 100)
    offset greatest(coalesce(p_desplazamiento, 0), 0);
end
$$;

create or replace function api.cambiar_estado(
  p_incidencia uuid, p_estado text, p_comentario text, p_duplicada_de uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_anterior gsb.estado_incidencia;
  v_nuevo gsb.estado_incidencia;
begin
  perform gsb.exigir_moderador();
  if char_length(btrim(coalesce(p_comentario, ''))) < 3 then
    raise exception 'El cambio de estado requiere un comentario' using errcode = 'check_violation';
  end if;
  begin
    v_nuevo := p_estado::gsb.estado_incidencia;
  exception when invalid_text_representation then
    raise exception 'Estado desconocido: %', p_estado using errcode = 'check_violation';
  end;

  select estado into v_anterior from gsb.incidencias where id = p_incidencia for update;
  if not found then
    raise exception 'Incidencia inexistente' using errcode = 'no_data_found';
  end if;

  perform set_config('gsb.comentario_cambio', btrim(p_comentario), true);
  update gsb.incidencias
  set estado = v_nuevo,
      duplicada_de = case when v_nuevo = 'duplicada' then p_duplicada_de else duplicada_de end
  where id = p_incidencia;
  perform set_config('gsb.comentario_cambio', '', true);

  perform gsb.auditar('cambiar_estado', 'incidencia', p_incidencia::text,
    jsonb_build_object('de', v_anterior, 'a', v_nuevo, 'comentario', btrim(p_comentario)));
end
$$;

create or replace function api.actualizar_incidencia(
  p_incidencia uuid,
  p_titulo text default null,
  p_descripcion text default null,
  p_referencia_lugar text default null,
  p_categorias text[] default null,
  p_perfiles gsb.perfil_accesibilidad[] default null,
  p_gravedad smallint default null,
  p_nota_publica text default null,
  p_nota_interna text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_categorias smallint[];
begin
  perform gsb.exigir_moderador();
  perform 1 from gsb.incidencias where id = p_incidencia for update;
  if not found then
    raise exception 'Incidencia inexistente' using errcode = 'no_data_found';
  end if;

  update gsb.incidencias set
    titulo = coalesce(btrim(p_titulo), titulo),
    descripcion = coalesce(btrim(p_descripcion), descripcion),
    referencia_lugar = coalesce(p_referencia_lugar, referencia_lugar),
    perfiles_afectados = coalesce(p_perfiles, perfiles_afectados),
    gravedad = coalesce(p_gravedad, gravedad),
    nota_publica = coalesce(p_nota_publica, nota_publica),
    nota_interna = coalesce(p_nota_interna, nota_interna)
  where id = p_incidencia;

  if p_categorias is not null then
    select array_agg(c.id) into v_categorias from gsb.categorias c
    where c.slug = any (p_categorias) and c.activa;
    if coalesce(cardinality(v_categorias), 0) = 0
       or cardinality(v_categorias) <> (select count(distinct s) from unnest(p_categorias) s) then
      raise exception 'Categorías no válidas' using errcode = 'check_violation';
    end if;
    delete from gsb.incidencia_categorias where incidencia_id = p_incidencia;
    insert into gsb.incidencia_categorias (incidencia_id, categoria_id)
    select p_incidencia, unnest(v_categorias);
  end if;

  perform gsb.auditar('actualizar_incidencia', 'incidencia', p_incidencia::text,
    jsonb_strip_nulls(jsonb_build_object(
      'titulo', p_titulo is not null, 'descripcion', p_descripcion is not null,
      'referencia_lugar', p_referencia_lugar is not null, 'categorias', p_categorias,
      'perfiles', p_perfiles, 'gravedad', p_gravedad,
      'nota_publica', p_nota_publica is not null, 'nota_interna', p_nota_interna is not null)));
end
$$;

create or replace function api.moderar_foto(
  p_foto uuid, p_decision text, p_texto_alternativo text default null, p_motivo text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_decision gsb.estado_moderacion;
begin
  perform gsb.exigir_moderador();
  if p_decision not in ('aprobada', 'rechazada') then
    raise exception 'Decisión no válida: %', p_decision using errcode = 'check_violation';
  end if;
  v_decision := p_decision::gsb.estado_moderacion;

  update gsb.fotos set
    estado_moderacion = v_decision,
    texto_alternativo = case when v_decision = 'aprobada' then btrim(p_texto_alternativo) else texto_alternativo end,
    motivo_rechazo = case when v_decision = 'rechazada' then btrim(p_motivo) else null end,
    moderada_por = auth.uid(),
    moderada_en = now()
  where id = p_foto;
  if not found then
    raise exception 'Foto inexistente' using errcode = 'no_data_found';
  end if;

  perform gsb.auditar('moderar_foto', 'foto', p_foto::text,
    jsonb_build_object('decision', v_decision, 'motivo', p_motivo));
end
$$;

commit;
select 'Bloque 9 de 11 aplicado correctamente' as resultado;
