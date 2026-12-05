-- =============================================================================
-- GSB-073 · P-34 (fotos sin moderar en incidencias cerradas) y retirada auditable de publicaciones.
--
-- 1. Al pasar una incidencia a «rechazada» o «duplicada», sus fotos pendientes y aprobadas se
--    rechazan en la misma transacción (motivo = comentario del cambio). Ninguna foto queda
--    pendiente sin poder moderarse ni aprobada en una incidencia que no es pública.
-- 2. Regularización de los casos anteriores a esta migración.
-- 3. api.retirar_publicacion: SOLO administración con MFA (aal2) y con motivo. Es la única vía para
--    pasar de un estado público a «rechazada». Queda en el historial encadenado y en la auditoría.
-- 4. Política de almacenamiento: el equipo (aal2) puede borrar de «fotos-publicas» únicamente los
--    archivos cuya foto está rechazada y no aprobada. Las fotos publicadas no se pueden borrar.
--
-- Idempotente (se puede ejecutar dos veces). No cambia roles, miembros ni MFA.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Fotos de incidencias cerradas sin publicar
-- -----------------------------------------------------------------------------
create or replace function gsb.cerrar_fotos_incidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := left(
    'Incidencia ' || new.estado::text || ': '
      || coalesce(nullif(btrim(current_setting('gsb.comentario_cambio', true)), ''), 'sin comentario'),
    1000);
begin
  if new.estado in ('rechazada', 'duplicada') then
    update gsb.fotos
    set estado_moderacion = 'rechazada',
        motivo_rechazo = v_motivo,
        moderada_por = auth.uid(),
        moderada_en = now()
    where incidencia_id = new.id and estado_moderacion in ('pendiente', 'aprobada');
  end if;
  return null;
end
$$;

drop trigger if exists incidencias_cerrar_fotos on gsb.incidencias;
create trigger incidencias_cerrar_fotos after update of estado on gsb.incidencias
  for each row when (new.estado is distinct from old.estado)
  execute function gsb.cerrar_fotos_incidencia();

-- -----------------------------------------------------------------------------
-- 2. Regularización (casos previos): se registra cada foto en la auditoría.
-- -----------------------------------------------------------------------------
with regularizadas as (
  update gsb.fotos f
  set estado_moderacion = 'rechazada',
      motivo_rechazo = 'Regularización P-34: la incidencia ya estaba ' || i.estado::text,
      moderada_en = now()
  from gsb.incidencias i
  where i.id = f.incidencia_id
    and i.estado in ('rechazada', 'duplicada')
    and f.estado_moderacion in ('pendiente', 'aprobada')
  returning f.id, f.incidencia_id, i.estado
)
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
select null, null, 'regularizar_foto_p34', 'foto', r.id::text,
       jsonb_build_object('incidencia', r.incidencia_id, 'estado_incidencia', r.estado)
from regularizadas r;

-- -----------------------------------------------------------------------------
-- 3. Retirada de una publicación (vía excepcional y auditada)
-- -----------------------------------------------------------------------------
-- Misma validación que en 20261203100100_incidencias.sql, salvo la excepción de la retirada:
-- de un estado público a «rechazada» solo si la activa api.retirar_publicacion (administración).
create or replace function gsb.validar_cambio_incidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ultima_reapertura timestamptz;
  v_retirada boolean;
begin
  -- Campos inmutables.
  if new.id <> old.id or new.codigo_publico <> old.codigo_publico
     or new.codigo_seguimiento_hash <> old.codigo_seguimiento_hash or new.creada_en <> old.creada_en then
    raise exception 'No se pueden modificar los identificadores ni la fecha de creación'
      using errcode = 'insufficient_privilege';
  end if;

  new.actualizada_en := now();

  if new.estado is distinct from old.estado then
    v_retirada := new.estado = 'rechazada'
      and old.estado = any (gsb.estados_publicos())
      and coalesce(current_setting('gsb.retirada_publicacion', true), '') = 'on'
      and gsb.es_administrador();

    if not gsb.transicion_permitida(old.estado, new.estado) and not v_retirada then
      raise exception 'Transición de estado no permitida: % → %', old.estado, new.estado
        using errcode = 'check_violation';
    end if;

    if new.estado = 'publicada' then
      if not exists (select 1 from gsb.incidencia_categorias where incidencia_id = new.id) then
        raise exception 'No se puede publicar una incidencia sin categoría' using errcode = 'check_violation';
      end if;
      if not new.foto_no_aportada and not exists (
        select 1 from gsb.fotos
        where incidencia_id = new.id and tipo = 'antes' and estado_moderacion = 'aprobada'
      ) then
        raise exception 'No se puede publicar sin al menos una fotografía aprobada (o sin indicar que no se pudo aportar)'
          using errcode = 'check_violation';
      end if;
      new.publicada_en := coalesce(new.publicada_en, now());
    end if;

    if new.estado = 'duplicada' then
      if new.duplicada_de is null or not exists (
        select 1 from gsb.incidencias o
        where o.id = new.duplicada_de and o.estado not in ('duplicada', 'rechazada')
      ) then
        raise exception 'Una incidencia duplicada debe remitir a otra incidencia válida'
          using errcode = 'check_violation';
      end if;
    elsif new.duplicada_de is not null and new.estado <> 'duplicada' then
      new.duplicada_de := null;
    end if;

    if new.estado = 'solucionada' then
      -- Solo con una comprobación "resuelta" registrada después de la última reapertura.
      select max(h.creado_en) into v_ultima_reapertura
      from gsb.historial_estados h
      where h.incidencia_id = new.id and h.estado_anterior = 'solucionada';

      if not exists (
        select 1 from gsb.comprobaciones c
        where c.incidencia_id = new.id and c.resultado = 'resuelta'
          and (v_ultima_reapertura is null or c.registrada_en > v_ultima_reapertura)
      ) then
        raise exception 'No se puede marcar como solucionada sin una comprobación registrada con resultado "resuelta"'
          using errcode = 'check_violation';
      end if;
      new.solucionada_en := now();
    elsif old.estado = 'solucionada' then
      new.solucionada_en := null;
    end if;

    new.cerrada_en := case when new.estado in ('solucionada', 'rechazada', 'duplicada') then now() end;
  end if;

  return new;
end
$$;

create or replace function api.retirar_publicacion(p_incidencia uuid, p_motivo text)
returns table (ruta_publica text)
language plpgsql security definer set search_path = '' as $$
declare
  v_estado gsb.estado_incidencia;
  v_codigo text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_rutas text[];
begin
  perform gsb.exigir_administrador();
  if char_length(v_motivo) < 10 then
    raise exception 'La retirada requiere un motivo de al menos 10 caracteres' using errcode = 'check_violation';
  end if;

  select i.estado, i.codigo_publico into v_estado, v_codigo
  from gsb.incidencias i where i.id = p_incidencia for update;
  if not found then
    raise exception 'Incidencia inexistente' using errcode = 'no_data_found';
  end if;
  if not (v_estado = any (gsb.estados_publicos())) then
    raise exception 'Solo se puede retirar una incidencia publicada (estado actual: %)', v_estado
      using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(f.ruta_publica order by f.subida_en), '{}') into v_rutas
  from gsb.fotos f
  where f.incidencia_id = p_incidencia and f.estado_moderacion = 'aprobada' and f.ruta_publica is not null;

  perform set_config('gsb.retirada_publicacion', 'on', true);
  perform set_config('gsb.comentario_cambio', left('Publicación retirada: ' || v_motivo, 1000), true);
  update gsb.incidencias set estado = 'rechazada' where id = p_incidencia;  -- las fotos, por el disparador
  perform set_config('gsb.retirada_publicacion', '', true);
  perform set_config('gsb.comentario_cambio', '', true);

  perform gsb.auditar('retirar_publicacion', 'incidencia', p_incidencia::text,
    jsonb_build_object('codigo', v_codigo, 'estado_anterior', v_estado, 'motivo', v_motivo,
                       'fotos_publicas', to_jsonb(v_rutas)));

  return query select unnest(v_rutas);
end
$$;

-- -----------------------------------------------------------------------------
-- 4. Borrado de archivos públicos que ya no deben serlo
-- -----------------------------------------------------------------------------
create or replace function gsb.foto_publica_retirable(p_nombre text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from gsb.fotos f
                 where f.ruta_publica = p_nombre and f.estado_moderacion = 'rechazada')
     and not exists (select 1 from gsb.fotos f
                     where f.ruta_publica = p_nombre and f.estado_moderacion <> 'rechazada')
$$;

drop policy if exists gsb_publicas_retirables_lectura on storage.objects;
create policy gsb_publicas_retirables_lectura on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos-publicas' and gsb.es_moderador() and gsb.foto_publica_retirable(name));

drop policy if exists gsb_publicas_retirables_borrado on storage.objects;
create policy gsb_publicas_retirables_borrado on storage.objects
  for delete to authenticated
  using (bucket_id = 'fotos-publicas' and gsb.es_moderador() and gsb.foto_publica_retirable(name));

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function gsb.cerrar_fotos_incidencia() from public;
revoke all on function gsb.validar_cambio_incidencia() from public;
revoke all on function gsb.foto_publica_retirable(text) from public;
revoke all on function api.retirar_publicacion(uuid, text) from public;

grant execute on function gsb.foto_publica_retirable(text) to authenticated;
grant execute on function api.retirar_publicacion(uuid, text) to authenticated;
