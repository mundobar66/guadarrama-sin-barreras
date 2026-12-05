-- =============================================================================
-- GSB-073/074 · P-34 Y RETIRADA DE PUBLICACIONES · proyecto gfijpxokvfbekuqxyjgm
--
-- REQUIERE AUTORIZACIÓN EXPRESA antes de ejecutarlo (cambia funciones, un disparador y dos
-- políticas de almacenamiento en producción).
--
-- CÓMO EJECUTARLO (UNA SOLA VEZ; si se repite, no cambia nada más):
--   Supabase → proyecto guadarrama-sin-barreras (gfijpxokvfbekuqxyjgm) → SQL Editor →
--   New query → pegar ESTE ARCHIVO COMPLETO → Run.
--
-- RESULTADO ESPERADO: una tabla de 13 filas, todas «OK»; la última, «INTERVENCIÓN COMPLETADA».
--   Si aparece un ERROR, NO se ha aplicado nada (ROLLBACK completo): copiar el mensaje.
--
-- QUÉ HACE (todo o nada, en una transacción):
--   0. Comprueba la identidad del proyecto con la huella de datos de GSB-048.
--   1. Aplica la migración 20261205100000_retirada_y_fotos_pendientes.sql, copiada LITERALMENTE
--      más abajo (comprobado por tests/unit/sql-manual.test.ts):
--        · disparador: al rechazar o marcar como duplicada una incidencia, sus fotos pendientes
--          o aprobadas se rechazan (P-34);
--        · regularización: lo mismo para las incidencias YA rechazadas (p. ej. GSB-2026-000001
--          y 000002), con una fila de auditoría por foto;
--        · api.retirar_publicacion (solo administración con MFA, con motivo, auditada);
--        · políticas para borrar de «fotos-publicas» SOLO archivos de fotos rechazadas.
--   2. Verifica ANTES del COMMIT que no cambia ninguna incidencia, ningún miembro del equipo,
--      ningún factor MFA ni ninguna foto ajena a la regularización.
-- No crea usuarios, no cambia roles ni MFA, no publica ni retira ninguna incidencia.
-- =============================================================================
begin;

-- 0. Identidad del proyecto (antes de cualquier cambio) -----------------------------
do $$
begin
  if current_database() <> 'postgres' or to_regnamespace('gsb') is null then
    raise exception 'ABORTADO: esta base no es la de Guadarrama sin barreras (falta el esquema gsb)';
  end if;
  if not exists (select 1 from gsb.incidencias
                 where codigo_publico = 'GSB-2026-000001'
                   and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
     or not exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002') then
    raise exception 'ABORTADO: la huella de datos no coincide con el proyecto gfijpxokvfbekuqxyjgm';
  end if;
end
$$;

-- Huella previa ----------------------------------------------------------------------
create temp table gsb_fotos_a_regularizar on commit drop as
select f.id from gsb.fotos f join gsb.incidencias i on i.id = f.incidencia_id
where i.estado in ('rechazada', 'duplicada') and f.estado_moderacion in ('pendiente', 'aprobada');

create temp table gsb_huella_inicial on commit drop as
select
  (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) as incidencias,
  (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as miembros,
  (select md5(coalesce(string_agg(f.id::text || f.status::text || f.factor_type::text, '|' order by f.id), ''))
     from auth.mfa_factors f) as factores,
  (select md5(coalesce(string_agg(f::text, '|' order by f.id), ''))
     from gsb.fotos f where f.id not in (select id from gsb_fotos_a_regularizar)) as fotos_ajenas,
  (select count(*) from gsb_fotos_a_regularizar) as a_regularizar,
  (select count(*) from gsb.auditoria where accion = 'regularizar_foto_p34') as auditoria_p34;

-- 1. MIGRACIÓN 20261205100000 (copia literal) ------------------------------------------
-- >>> INICIO DE LA MIGRACIÓN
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
-- <<< FIN DE LA MIGRACIÓN

-- 2. Verificaciones (antes del COMMIT) -------------------------------------------------
create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Disparador incidencias_cerrar_fotos creado y activo',
       exists (select 1 from pg_trigger t where t.tgrelid = 'gsb.incidencias'::regclass
               and t.tgname = 'incidencias_cerrar_fotos' and t.tgenabled = 'O')
union all
select 2, 'Funciones nuevas SECURITY DEFINER con search_path vacío',
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname, p.proname) in (('gsb', 'cerrar_fotos_incidencia'), ('gsb', 'validar_cambio_incidencia'),
                                          ('gsb', 'foto_publica_retirable'), ('api', 'retirar_publicacion'))
          and p.prosecdef and p.proconfig @> array['search_path=""']) = 4
union all
select 3, 'api.retirar_publicacion: solo authenticated (ni anon ni PUBLIC)',
       has_function_privilege('authenticated', 'api.retirar_publicacion(uuid,text)', 'execute')
       and not has_function_privilege('anon', 'api.retirar_publicacion(uuid,text)', 'execute')
       and not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                       where p.oid = 'api.retirar_publicacion(uuid,text)'::regprocedure and a.grantee = 0)
union all
select 4, 'Funciones de disparador sin permiso para anon ni authenticated',
       not has_function_privilege('anon', 'gsb.cerrar_fotos_incidencia()', 'execute')
       and not has_function_privilege('authenticated', 'gsb.cerrar_fotos_incidencia()', 'execute')
       and not has_function_privilege('anon', 'gsb.validar_cambio_incidencia()', 'execute')
       and not has_function_privilege('authenticated', 'gsb.validar_cambio_incidencia()', 'execute')
union all
select 5, 'Políticas de fotos-publicas retirables (lectura y borrado) creadas',
       (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
        and policyname in ('gsb_publicas_retirables_lectura', 'gsb_publicas_retirables_borrado')) = 2
union all
select 6, 'Sigue prohibido el paso directo de publicada a rechazada',
       not gsb.transicion_permitida('publicada', 'rechazada')
union all
select 7, 'Incidencias sin ningún cambio (estados, fechas y datos)',
       (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i)
       = (select incidencias from gsb_huella_inicial)
union all
select 8, 'Miembros del equipo y factores MFA sin cambios',
       (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m)
       = (select miembros from gsb_huella_inicial)
       and (select md5(coalesce(string_agg(f.id::text || f.status::text || f.factor_type::text, '|' order by f.id), ''))
            from auth.mfa_factors f) = (select factores from gsb_huella_inicial)
union all
select 9, 'Fotos ajenas sin cambios; las regularizadas, rechazadas con motivo P-34',
       (select md5(coalesce(string_agg(f::text, '|' order by f.id), ''))
          from gsb.fotos f where f.id not in (select id from gsb_fotos_a_regularizar))
       = (select fotos_ajenas from gsb_huella_inicial)
       and not exists (select 1 from gsb.fotos f join gsb_fotos_a_regularizar r on r.id = f.id
                       where f.estado_moderacion <> 'rechazada'
                          or f.motivo_rechazo not like 'Regularización P-34:%')
union all
select 10, 'Ninguna foto pendiente ni aprobada en incidencias rechazadas o duplicadas (P-34)',
       not exists (select 1 from gsb.fotos f join gsb.incidencias i on i.id = f.incidencia_id
                   where i.estado in ('rechazada', 'duplicada') and f.estado_moderacion in ('pendiente', 'aprobada'))
union all
select 11, 'Una fila de auditoría por cada foto regularizada',
       (select count(*) from gsb.auditoria where accion = 'regularizar_foto_p34')
       = (select auditoria_p34 + a_regularizar from gsb_huella_inicial)
union all
select 12, 'Fotos regularizadas en esta ejecución: ' || (select a_regularizar from gsb_huella_inicial),
       true;

do $$
declare
  v_fallos text;
  v_total integer;
begin
  select count(*), string_agg(orden || '. ' || comprobacion, '; ' order by orden) filter (where ok is not true)
  into v_total, v_fallos from gsb_verificacion;
  if v_total <> 12 then
    raise exception 'ABORTADO: se esperaban 12 verificaciones y hay %', v_total;
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). Verificaciones fallidas: %', v_fallos;
  end if;
end
$$;

insert into gsb_verificacion values (13, 'INTERVENCIÓN COMPLETADA', true);

commit;

-- Resultado que debe verse: 13 filas, todas «OK».
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado
from gsb_verificacion order by orden;
