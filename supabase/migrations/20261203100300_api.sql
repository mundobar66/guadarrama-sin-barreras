-- =============================================================================
-- Guadarrama sin barreras · Migración 4 · API (funciones RPC)
--
-- Públicas (anon y authenticated): solo devuelven datos de incidencias en estado
--   público, sin datos de contacto, hashes, notas internas ni identificadores de
--   usuarios. Resultados paginados con límite máximo.
-- De equipo (authenticated): comprueban rol activo + MFA en cada llamada, validan
--   reglas, escriben historial y auditoría.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Públicas
-- -----------------------------------------------------------------------------
create or replace function api.categorias()
returns table (slug text, nombre text, descripcion text, orden smallint)
language sql stable security definer set search_path = '' as $$
  select c.slug, c.nombre, c.descripcion, c.orden
  from gsb.categorias c
  where c.activa
  order by c.orden, c.nombre
$$;

create or replace function api.incidencias_publicas(
  p_categoria text default null,
  p_estado text default null,
  p_limite integer default 100,
  p_desplazamiento integer default 0
) returns table (
  codigo_publico text, titulo text, descripcion text, lat numeric, lng numeric,
  referencia_lugar text, estado text, categorias text[], perfiles_afectados text[],
  publicada_en timestamptz, actualizada_en timestamptz, solucionada_en timestamptz,
  nota_publica text
)
language sql stable security definer set search_path = '' as $$
  select i.codigo_publico, i.titulo, i.descripcion, i.lat, i.lng, i.referencia_lugar,
         i.estado::text,
         array(select c.slug from gsb.incidencia_categorias ic
               join gsb.categorias c on c.id = ic.categoria_id
               where ic.incidencia_id = i.id order by c.orden),
         i.perfiles_afectados::text[],
         i.publicada_en, i.actualizada_en, i.solucionada_en, i.nota_publica
  from gsb.incidencias i
  where i.estado = any (gsb.estados_publicos())
    and (p_estado is null or i.estado::text = p_estado)
    and (p_categoria is null or exists (
      select 1 from gsb.incidencia_categorias ic join gsb.categorias c on c.id = ic.categoria_id
      where ic.incidencia_id = i.id and c.slug = p_categoria))
  order by i.publicada_en desc, i.codigo_publico
  limit least(greatest(coalesce(p_limite, 100), 1), 200)
  offset least(greatest(coalesce(p_desplazamiento, 0), 0), 100000)
$$;

create or replace function api.incidencia_publica(p_codigo text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'codigo_publico', i.codigo_publico,
    'titulo', i.titulo,
    'descripcion', i.descripcion,
    'lat', i.lat,
    'lng', i.lng,
    'referencia_lugar', i.referencia_lugar,
    'estado', i.estado,
    'categorias', array(select c.slug from gsb.incidencia_categorias ic
                        join gsb.categorias c on c.id = ic.categoria_id
                        where ic.incidencia_id = i.id order by c.orden),
    'perfiles_afectados', i.perfiles_afectados,
    'publicada_en', i.publicada_en,
    'actualizada_en', i.actualizada_en,
    'solucionada_en', i.solucionada_en,
    'nota_publica', i.nota_publica,
    'fotos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', f.tipo, 'ruta', f.ruta_publica,
                                          'texto_alternativo', f.texto_alternativo)
                       order by f.tipo, f.subida_en)
      from gsb.fotos f
      where f.incidencia_id = i.id and f.estado_moderacion = 'aprobada'), '[]'),
    'actuaciones', coalesce((
      select jsonb_agg(jsonb_build_object('autor', a.autor, 'descripcion', a.descripcion,
                                          'fecha', a.fecha,
                                          'acreditada', a.autor = 'ayuntamiento')
                       order by a.fecha, a.registrada_en)
      from gsb.actuaciones a
      where a.incidencia_id = i.id and a.publica), '[]'),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('estado', h.estado_nuevo, 'fecha', h.creado_en) order by h.id)
      from gsb.historial_estados h
      where h.incidencia_id = i.id and h.estado_nuevo = any (gsb.estados_publicos())), '[]')
  )
  from gsb.incidencias i
  where i.codigo_publico = upper(btrim(p_codigo))
    and i.estado = any (gsb.estados_publicos())
$$;

-- Consulta con el código PRIVADO de seguimiento. Protegida contra enumeración:
-- 128 bits de entropía + límite de intentos fallidos por cliente y global.
create or replace function api.consultar_seguimiento(p_codigo text)
returns table (codigo_publico text, estado text, recibida_en timestamptz,
               actualizada_en timestamptz, visible_en_el_mapa boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_normalizado text := gsb.normalizar_codigo_seguimiento(p_codigo);
  v_cabeceras jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_ip text := coalesce(btrim(split_part(v_cabeceras ->> 'x-forwarded-for', ',', 1)), 'sin-cabecera');
  v_clave bytea := extensions.digest(convert_to((gsb.config('sal_seudonimizacion') #>> '{}') || v_ip, 'UTF8'), 'sha256');
  v_ventana interval := make_interval(mins => (gsb.config('seguimiento_ventana_minutos'))::integer);
  v_fallos integer;
  v_fallos_globales integer;
begin
  select count(*) into v_fallos from gsb.intentos_seguimiento
  where clave_cliente = v_clave and creado_en > now() - v_ventana;
  select count(*) into v_fallos_globales from gsb.intentos_seguimiento
  where creado_en > now() - interval '1 minute';

  if v_fallos >= (gsb.config('seguimiento_max_fallos'))::integer or v_fallos_globales >= (gsb.config('seguimiento_max_fallos_globales_minuto'))::integer then
    raise exception 'Demasiados intentos. Inténtalo de nuevo más tarde.' using errcode = 'GS429';
  end if;

  return query
    select i.codigo_publico, i.estado::text, i.creada_en, i.actualizada_en,
           i.estado = any (gsb.estados_publicos())
    from gsb.incidencias i
    where v_normalizado is not null
      and i.codigo_seguimiento_hash = gsb.hash_codigo_seguimiento(v_normalizado);

  if not found then
    insert into gsb.intentos_seguimiento (clave_cliente) values (v_clave);
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- Equipo
-- -----------------------------------------------------------------------------
create or replace function api.mi_perfil()
returns table (rol text, mfa_verificado boolean)
language sql stable security definer set search_path = '' as $$
  select gsb.rol_actual()::text, gsb.mfa_verificado()
$$;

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

create or replace function api.registrar_actuacion(
  p_incidencia uuid, p_autor text, p_descripcion text, p_fecha date,
  p_acreditacion text default null, p_publica boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform gsb.exigir_moderador();
  if p_autor not in ('vxg', 'ayuntamiento') then
    raise exception 'Autor no válido: %', p_autor using errcode = 'check_violation';
  end if;
  insert into gsb.actuaciones (incidencia_id, autor, descripcion, fecha, acreditacion, publica, registrada_por)
  values (p_incidencia, p_autor::gsb.autor_actuacion, btrim(p_descripcion), p_fecha,
          nullif(btrim(p_acreditacion), ''), coalesce(p_publica, true), auth.uid())
  returning id into v_id;
  perform gsb.auditar('registrar_actuacion', 'incidencia', p_incidencia::text,
    jsonb_build_object('actuacion', v_id, 'autor', p_autor));
  return v_id;
end
$$;

create or replace function api.registrar_comprobacion(
  p_incidencia uuid, p_resultado text, p_metodo text, p_fecha date,
  p_observaciones text default null, p_foto uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform gsb.exigir_moderador();
  insert into gsb.comprobaciones (incidencia_id, resultado, metodo, fecha, observaciones, foto_id, comprobada_por)
  values (p_incidencia, p_resultado::gsb.resultado_comprobacion, p_metodo::gsb.metodo_comprobacion,
          p_fecha, nullif(btrim(p_observaciones), ''), p_foto, auth.uid())
  returning id into v_id;
  perform gsb.auditar('registrar_comprobacion', 'incidencia', p_incidencia::text,
    jsonb_build_object('comprobacion', v_id, 'resultado', p_resultado, 'metodo', p_metodo));
  return v_id;
end
$$;

-- Acceso a datos de contacto: auditado y con límite por hora (evita consultas masivas).
create or replace function api.ver_contacto(p_incidencia uuid)
returns table (nombre text, email text, telefono text, consentimiento_en timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_consultas integer;
begin
  perform gsb.exigir_moderador();
  select count(*) into v_consultas from gsb.auditoria
  where usuario_id = auth.uid() and accion = 'ver_contacto' and creado_en > now() - interval '1 hour';
  if v_consultas >= (gsb.config('contactos_max_consultas_hora'))::integer then
    raise exception 'Límite de consultas de datos de contacto alcanzado. Inténtalo más tarde.'
      using errcode = 'GS429';
  end if;
  perform gsb.auditar('ver_contacto', 'incidencia', p_incidencia::text);
  return query
    select c.nombre, c.email, c.telefono, c.consentimiento_en
    from gsb.contactos c where c.incidencia_id = p_incidencia;
end
$$;

create or replace function api.verificar_historial(p_incidencia uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  return gsb.historial_integro(p_incidencia);
end
$$;

-- -----------------------------------------------------------------------------
-- Administración
-- -----------------------------------------------------------------------------
create or replace function api.asignar_rol(p_usuario uuid, p_rol text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rol gsb.rol_equipo;
begin
  perform gsb.exigir_administrador();
  if p_usuario = auth.uid() then
    raise exception 'No puedes modificar tu propio rol' using errcode = 'insufficient_privilege';
  end if;
  if p_rol not in ('moderador', 'administrador') then
    raise exception 'Rol no válido: %', p_rol using errcode = 'check_violation';
  end if;
  v_rol := p_rol::gsb.rol_equipo;
  insert into gsb.miembros_equipo (usuario_id, rol, activo, creado_por)
  values (p_usuario, v_rol, true, auth.uid())
  on conflict (usuario_id) do update set
    rol = excluded.rol, activo = true, revocado_en = null, revocado_por = null;
  perform gsb.auditar('asignar_rol', 'miembro_equipo', p_usuario::text, jsonb_build_object('rol', v_rol));
end
$$;

create or replace function api.revocar_rol(p_usuario uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform gsb.exigir_administrador();
  if p_usuario = auth.uid() then
    raise exception 'No puedes revocar tu propio acceso' using errcode = 'insufficient_privilege';
  end if;
  update gsb.miembros_equipo
  set activo = false, revocado_en = now(), revocado_por = auth.uid()
  where usuario_id = p_usuario and activo;
  if not found then
    raise exception 'El usuario no tiene un rol activo' using errcode = 'no_data_found';
  end if;
  perform gsb.auditar('revocar_rol', 'miembro_equipo', p_usuario::text);
end
$$;

create or replace function api.actualizar_configuracion(
  p_clave text, p_valor jsonb, p_aprobado_por_vxg boolean default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_anterior jsonb;
begin
  perform gsb.exigir_administrador();
  if p_clave = 'sal_seudonimizacion' then
    raise exception 'Esta clave no se puede modificar' using errcode = 'insufficient_privilege';
  end if;
  select valor into v_anterior from gsb.configuracion where clave = p_clave for update;
  if not found then
    raise exception 'Clave de configuración desconocida: %', p_clave using errcode = 'no_data_found';
  end if;
  update gsb.configuracion set
    valor = p_valor,
    aprobado_por_vxg = coalesce(p_aprobado_por_vxg, aprobado_por_vxg),
    actualizado_en = now(),
    actualizado_por = auth.uid()
  where clave = p_clave;
  perform gsb.auditar('actualizar_configuracion', 'configuracion', p_clave,
    jsonb_build_object('anterior', v_anterior, 'nuevo', p_valor, 'aprobado_por_vxg', p_aprobado_por_vxg));
end
$$;

-- -----------------------------------------------------------------------------
-- Privilegios de ejecución
-- -----------------------------------------------------------------------------
revoke all on all functions in schema api from public;
revoke all on all functions in schema gsb from public;

grant execute on function
  api.categorias(),
  api.incidencias_publicas(text, text, integer, integer),
  api.incidencia_publica(text),
  api.consultar_seguimiento(text)
  to anon, authenticated;

grant execute on function
  api.mi_perfil(),
  api.bandeja_moderacion(text, integer, integer),
  api.cambiar_estado(uuid, text, text, uuid),
  api.actualizar_incidencia(uuid, text, text, text, text[], gsb.perfil_accesibilidad[], smallint, text, text),
  api.moderar_foto(uuid, text, text, text),
  api.registrar_actuacion(uuid, text, text, date, text, boolean),
  api.registrar_comprobacion(uuid, text, text, date, text, uuid),
  api.ver_contacto(uuid),
  api.verificar_historial(uuid),
  api.asignar_rol(uuid, text),
  api.revocar_rol(uuid),
  api.actualizar_configuracion(text, jsonb, boolean)
  to authenticated;

-- Funciones auxiliares usadas en políticas RLS (deben poder evaluarse).
grant execute on function
  gsb.mfa_verificado(), gsb.rol_actual(), gsb.es_moderador(), gsb.es_administrador()
  to authenticated, service_role;

-- Funciones del servidor (Edge Functions con service_role).
grant execute on function
  gsb.registrar_incidencia(text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  gsb.registrar_foto(uuid, text, gsb.tipo_foto),
  gsb.marcar_foto_procesada(uuid, text),
  gsb.purgar_datos_caducados()
  to service_role;
