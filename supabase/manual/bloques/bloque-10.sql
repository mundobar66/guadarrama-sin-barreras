-- BLOQUE 10 de 11 · Migración 4 (20261203100300_api.sql), parte 3 de 3
begin;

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

grant execute on function
  gsb.mfa_verificado(), gsb.rol_actual(), gsb.es_moderador(), gsb.es_administrador()
  to authenticated, service_role;

grant execute on function
  gsb.registrar_incidencia(text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  gsb.registrar_foto(uuid, text, gsb.tipo_foto),
  gsb.marcar_foto_procesada(uuid, text),
  gsb.purgar_datos_caducados()
  to service_role;

commit;
select 'Bloque 10 de 11 aplicado correctamente' as resultado;
