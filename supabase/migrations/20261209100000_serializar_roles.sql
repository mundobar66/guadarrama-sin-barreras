-- =============================================================================
-- P-40 (GSB-098, GSB-199) · Serialización de las operaciones de equipo
-- =============================================================================
-- Riesgo que corrige (docs/revision-seguridad-equipo.md): si dos cuentas de administración se
-- revocan (o se rebajan a moderador) la una a la otra A LA VEZ, cada transacción comprueba su
-- propio rol antes de que la otra confirme, las dos terminan y no queda ninguna administración.
--
-- Solución:
--   1. `lock table gsb.miembros_equipo in share row exclusive mode`: este modo choca consigo mismo y
--      con cualquier escritura en la tabla, pero NO con las lecturas (`gsb.rol_actual()`), así que
--      la moderación no se detiene. Solo una operación de equipo avanza a la vez; el bloqueo se
--      libera al terminar la transacción (cada llamada RPC es una transacción).
--   2. Ya dentro del bloqueo, se repite `gsb.exigir_administrador()`. Cada sentencia de PL/pgSQL
--      toma una instantánea nueva (READ COMMITTED, el nivel de PostgREST), así que ve la revocación
--      que la otra transacción acaba de confirmar: la segunda operación falla.
--   3. Defensa en profundidad: se rechaza cualquier cambio que deje CERO administraciones activas.
--
-- Sin cambios de firma, propietario, `search_path` ni permisos (`create or replace` conserva el
-- ACL: `execute` solo para `authenticated`). Aplicación en producción: SQL manual 17
-- (`docs/procedimiento-sql-17.md`), con autorización expresa.
-- =============================================================================

create or replace function api.asignar_rol(p_usuario uuid, p_rol text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rol gsb.rol_equipo;
  v_actual gsb.rol_equipo;
begin
  perform gsb.exigir_administrador();
  if p_usuario = auth.uid() then
    raise exception 'No puedes modificar tu propio rol' using errcode = 'insufficient_privilege';
  end if;
  if p_rol not in ('moderador', 'administrador') then
    raise exception 'Rol no válido: %', p_rol using errcode = 'check_violation';
  end if;
  v_rol := p_rol::gsb.rol_equipo;
  -- P-40: una sola operación de equipo a la vez; después, comprobación con datos confirmados.
  lock table gsb.miembros_equipo in share row exclusive mode;
  perform gsb.exigir_administrador();
  select m.rol into v_actual from gsb.miembros_equipo m where m.usuario_id = p_usuario and m.activo;
  if v_actual = 'administrador' and v_rol <> 'administrador' and not exists (
    select 1 from gsb.miembros_equipo m
    where m.activo and m.rol = 'administrador' and m.usuario_id <> p_usuario
  ) then
    raise exception 'Debe quedar al menos una cuenta de administración activa'
      using errcode = 'insufficient_privilege';
  end if;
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
  -- P-40: una sola operación de equipo a la vez; después, comprobación con datos confirmados.
  lock table gsb.miembros_equipo in share row exclusive mode;
  perform gsb.exigir_administrador();
  if not exists (
    select 1 from gsb.miembros_equipo m
    where m.activo and m.rol = 'administrador' and m.usuario_id <> p_usuario
  ) then
    raise exception 'Debe quedar al menos una cuenta de administración activa'
      using errcode = 'insufficient_privilege';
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
