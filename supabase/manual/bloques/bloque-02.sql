-- BLOQUE 2 de 11 · Migración 1 (20261203100000_fundamentos.sql), parte 2 de 2
begin;

create or replace function gsb.exigir_moderador() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or gsb.rol_actual() is null then
    raise exception 'Operación reservada al equipo de moderación' using errcode = 'insufficient_privilege';
  end if;
  if not gsb.mfa_verificado() then
    raise exception 'Se requiere autenticación multifactor (aal2)' using errcode = 'insufficient_privilege';
  end if;
end
$$;

create or replace function gsb.exigir_administrador() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or gsb.rol_actual() is distinct from 'administrador' then
    raise exception 'Operación reservada a administradores' using errcode = 'insufficient_privilege';
  end if;
  if not gsb.mfa_verificado() then
    raise exception 'Se requiere autenticación multifactor (aal2)' using errcode = 'insufficient_privilege';
  end if;
end
$$;

create or replace function gsb.auditar(
  p_accion text, p_entidad text, p_entidad_id text, p_detalles jsonb default '{}'
) returns void
language sql security definer set search_path = '' as $$
  insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
  values (auth.uid(), gsb.rol_actual(), p_accion, p_entidad, p_entidad_id, coalesce(p_detalles, '{}'))
$$;

create policy miembros_lectura_admin on gsb.miembros_equipo
  for select to authenticated using (gsb.es_administrador());

create policy miembros_lectura_propia on gsb.miembros_equipo
  for select to authenticated using (usuario_id = auth.uid());

create policy auditoria_lectura_admin on gsb.auditoria
  for select to authenticated using (gsb.es_administrador());

create policy configuracion_lectura_admin on gsb.configuracion
  for select to authenticated
  using (gsb.es_administrador() and clave <> 'sal_seudonimizacion');

grant select on gsb.miembros_equipo, gsb.auditoria to authenticated;

grant select (clave, valor, descripcion, aprobado_por_vxg, actualizado_en)
  on gsb.configuracion to authenticated;

grant execute on function
  gsb.mfa_verificado(), gsb.rol_actual(), gsb.es_moderador(), gsb.es_administrador()
  to authenticated, service_role;

commit;
select 'Bloque 2 de 11 aplicado correctamente' as resultado;
