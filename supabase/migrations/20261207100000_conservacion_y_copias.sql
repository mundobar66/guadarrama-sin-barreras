-- =============================================================================
-- GSB-124 · Conservación de datos (P-44, P-45) y credencial de mínimos privilegios para las
-- copias de seguridad (P-41).
--
-- NO ACTIVA NINGUNA PURGA. Todo borrado depende de un plazo con `aprobado_por_vxg = true`, que
-- solo puede marcar la administración (api.actualizar_configuracion, con MFA) tras la decisión de
-- VXG. Los plazos nuevos se crean SIN aprobar.
--
-- 1. Plazos nuevos (provisionales): incidencias rechazadas o duplicadas y auditoría.
-- 2. Solo inserción con UNA excepción: el borrado por caducidad del historial y de la auditoría,
--    y solo dentro de gsb.purgar_datos_caducados (marca local de su transacción).
-- 3. P-44: la base de datos no puede borrar archivos de Storage. Las fotos rechazadas caducadas ya
--    NO se borran aquí (dejaban el archivo huérfano en la cuarentena): las borra la función
--    `purgar-archivos` (primero el archivo, después la fila), mediante dos funciones del servidor.
-- 4. P-45: borrado de las incidencias rechazadas o duplicadas caducadas, con su historial, y
--    borrado de la auditoría caducada.
-- 5. P-41: rol `gsb_copias`, solo lectura del esquema gsb, sin acceso a cuentas ni a MFA, y sin
--    inicio de sesión hasta que se active con gsb.activar_credencial_copias().
--
-- Idempotente. No cambia roles del equipo, miembros, MFA ni autenticación.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Plazos nuevos, SIN aprobar
-- -----------------------------------------------------------------------------
insert into gsb.configuracion (clave, valor, descripcion) values
  ('conservacion_incidencias_no_publicadas_dias', '365',
   'Días que se conservan las incidencias rechazadas o duplicadas (con su historial) tras su cierre. PROVISIONAL: pendiente de aprobación por VXG.'),
  ('conservacion_auditoria_dias', '1095',
   'Días que se conserva el registro de auditoría. PROVISIONAL: pendiente de aprobación por VXG.')
on conflict (clave) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Solo inserción, con la excepción controlada de la purga
-- -----------------------------------------------------------------------------
create or replace function gsb.impedir_modificacion() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Única excepción: BORRAR filas del historial o de la auditoría durante
  -- gsb.purgar_datos_caducados(), que activa la marca solo en su transacción. Nunca se permite
  -- modificar una fila ni vaciar una tabla (TRUNCATE), ni tocar actuaciones o comprobaciones.
  if tg_op = 'DELETE' and tg_level = 'ROW'
     and tg_table_name in ('historial_estados', 'auditoria')
     and current_setting('gsb.purga_en_curso', true) = 'si' then
    return old;
  end if;
  raise exception 'La tabla % es de solo inserción: no se permite %', tg_table_name, tg_op
    using errcode = 'insufficient_privilege';
end
$$;

-- -----------------------------------------------------------------------------
-- 3. Fotos rechazadas caducadas (P-44)
-- -----------------------------------------------------------------------------
-- Fotos rechazadas cuyo plazo ha vencido. Vacía si VXG no ha aprobado el plazo. Las fotos usadas
-- como prueba de una comprobación no se borran nunca.
create or replace function gsb.fotos_rechazadas_caducadas() returns setof gsb.fotos
language sql stable security definer set search_path = '' as $$
  select f.*
  from gsb.fotos f
  join gsb.configuracion c on c.clave = 'conservacion_fotos_rechazadas_dias' and c.aprobado_por_vxg
  where f.estado_moderacion = 'rechazada'
    and f.moderada_en < now() - make_interval(days => (c.valor)::integer)
    and not exists (select 1 from gsb.comprobaciones x where x.foto_id = f.id)
$$;

-- Lista para la función `purgar-archivos` (solo el servidor).
create or replace function api.servidor_fotos_para_borrar(p_limite integer default 50)
returns table (foto_id uuid, ruta_cuarentena text, ruta_publica text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.ruta_cuarentena, f.ruta_publica
  from gsb.fotos_rechazadas_caducadas() f
  order by f.moderada_en
  limit greatest(1, least(coalesce(p_limite, 50), 200))
$$;

-- Tras borrar los archivos, borra la fila (solo si la foto SIGUE rechazada y caducada) y lo audita.
create or replace function api.servidor_confirmar_borrado_foto(p_foto uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_incidencia uuid;
begin
  delete from gsb.fotos f
  where f.id = p_foto
    and exists (select 1 from gsb.fotos_rechazadas_caducadas() x where x.id = p_foto)
  returning f.incidencia_id into v_incidencia;
  if not found then
    return false;
  end if;
  insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
  values (null, null, 'purga_foto', 'foto', p_foto::text,
          jsonb_build_object('incidencia_id', v_incidencia));
  return true;
end
$$;

-- -----------------------------------------------------------------------------
-- 4. Purga diaria (sustituye a la de 20261203130000)
-- -----------------------------------------------------------------------------
create or replace function gsb.purgar_datos_caducados() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb := '{}';
  v_n integer;
  v_cfg record;
  v_inc record;
begin
  -- Contactos (sin cambios).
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

  -- Fotos rechazadas (P-44): solo se cuentan. Las borra `purgar-archivos`, archivo incluido.
  select aprobado_por_vxg into v_cfg from gsb.configuracion where clave = 'conservacion_fotos_rechazadas_dias';
  if v_cfg.aprobado_por_vxg then
    select count(*) into v_n from gsb.fotos_rechazadas_caducadas();
    v_resultado := v_resultado || jsonb_build_object('fotos_rechazadas_pendientes_de_archivo', v_n);
  else
    v_resultado := v_resultado || jsonb_build_object('fotos_rechazadas', 'plazo pendiente de aprobación');
  end if;

  -- Registros técnicos de seguridad (sin cambios).
  delete from gsb.intentos_seguimiento
  where creado_en < now() - make_interval(days => (gsb.config('conservacion_intentos_seguimiento_dias'))::integer);
  get diagnostics v_n = row_count;
  v_resultado := v_resultado || jsonb_build_object('intentos_seguimiento', v_n);

  delete from gsb.envios_recientes where creado_en < now() - interval '1 day';
  get diagnostics v_n = row_count;
  v_resultado := v_resultado || jsonb_build_object('envios_recientes', v_n);

  -- Incidencias rechazadas o duplicadas caducadas (P-45). Solo cuando ya no les quedan fotos
  -- (sus archivos se borran antes) ni actuaciones o comprobaciones, y ninguna otra incidencia las
  -- señala como original. Se borran con su historial; categorías y contacto, en cascada.
  select valor, aprobado_por_vxg into v_cfg from gsb.configuracion
  where clave = 'conservacion_incidencias_no_publicadas_dias';
  if v_cfg.aprobado_por_vxg then
    v_n := 0;
    perform set_config('gsb.purga_en_curso', 'si', true);
    for v_inc in
      select i.id, i.codigo_publico, i.estado
      from gsb.incidencias i
      where i.estado in ('rechazada', 'duplicada')
        and i.cerrada_en is not null
        and i.cerrada_en < now() - make_interval(days => (v_cfg.valor)::integer)
        and not exists (select 1 from gsb.fotos f where f.incidencia_id = i.id)
        and not exists (select 1 from gsb.actuaciones a where a.incidencia_id = i.id)
        and not exists (select 1 from gsb.comprobaciones x where x.incidencia_id = i.id)
        and not exists (select 1 from gsb.incidencias o where o.duplicada_de = i.id)
      order by i.cerrada_en
    loop
      delete from gsb.historial_estados where incidencia_id = v_inc.id;
      delete from gsb.incidencias where id = v_inc.id;
      insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
      values (null, null, 'purga_incidencia', 'incidencia', v_inc.id::text,
              jsonb_build_object('codigo_publico', v_inc.codigo_publico, 'estado', v_inc.estado));
      v_n := v_n + 1;
    end loop;
    perform set_config('gsb.purga_en_curso', '', true);
    v_resultado := v_resultado || jsonb_build_object('incidencias_no_publicadas', v_n);
  else
    v_resultado := v_resultado || jsonb_build_object('incidencias_no_publicadas', 'plazo pendiente de aprobación');
  end if;

  -- Auditoría caducada (P-45).
  select valor, aprobado_por_vxg into v_cfg from gsb.configuracion where clave = 'conservacion_auditoria_dias';
  if v_cfg.aprobado_por_vxg then
    perform set_config('gsb.purga_en_curso', 'si', true);
    delete from gsb.auditoria
    where creado_en < now() - make_interval(days => (v_cfg.valor)::integer);
    get diagnostics v_n = row_count;
    perform set_config('gsb.purga_en_curso', '', true);
    v_resultado := v_resultado || jsonb_build_object('auditoria', v_n);
  else
    v_resultado := v_resultado || jsonb_build_object('auditoria', 'plazo pendiente de aprobación');
  end if;

  return v_resultado;
end
$$;

-- -----------------------------------------------------------------------------
-- 5. Credencial de copias de seguridad (P-41): solo lectura del esquema gsb
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'gsb_copias') then
    create role gsb_copias nologin noinherit;
  end if;
end
$$;
-- Aunque alguien le diera más permisos, sus transacciones son de solo lectura.
alter role gsb_copias set default_transaction_read_only = on;
alter role gsb_copias connection limit 2;

grant usage on schema gsb to gsb_copias;
grant select on all tables in schema gsb to gsb_copias;
grant select on all sequences in schema gsb to gsb_copias;
alter default privileges in schema gsb grant select on tables to gsb_copias;
alter default privileges in schema gsb grant select on sequences to gsb_copias;

-- RLS: lectura completa SOLO para gsb_copias (pg_dump --enable-row-security). Sin política, pg_dump
-- con RLS devolvería CERO filas sin avisar; por eso la copia comprueba antes
-- gsb.copias_tablas_sin_politica() y falla si una tabla nueva no tiene la política.
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'gsb' loop
    execute format('drop policy if exists copias_lectura on gsb.%I', t.tablename);
    execute format('create policy copias_lectura on gsb.%I for select to gsb_copias using (true)',
                   t.tablename);
  end loop;
end
$$;

create or replace function gsb.copias_tablas_sin_politica() returns setof text
language sql stable security definer set search_path = '' as $$
  select t.tablename::text
  from pg_tables t
  where t.schemaname = 'gsb'
    and not exists (
      select 1 from pg_policies p
      where p.schemaname = 'gsb' and p.tablename = t.tablename
        and p.policyname = 'copias_lectura' and 'gsb_copias' = any (p.roles)
    )
  order by 1
$$;

-- Activa (o renueva) el inicio de sesión de gsb_copias con una contraseña ALEATORIA que se muestra
-- una sola vez en el resultado. Así no hace falta la contraseña de la base de datos ni escribir
-- una clave en el editor SQL (que guarda el historial de consultas). La ejecuta la administración
-- técnica en el editor SQL de Supabase, con autorización. Nadie más puede ejecutarla.
create or replace function gsb.activar_credencial_copias() returns text
language plpgsql set search_path = '' as $$
declare
  v_clave text := translate(encode(extensions.gen_random_bytes(30), 'base64'), '+/=', 'kQz');
begin
  execute format('alter role gsb_copias with login password %L', v_clave);
  return v_clave;
end
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function
  gsb.fotos_rechazadas_caducadas(),
  gsb.copias_tablas_sin_politica(),
  gsb.activar_credencial_copias(),
  api.servidor_fotos_para_borrar(integer),
  api.servidor_confirmar_borrado_foto(uuid)
  from public, anon, authenticated;
revoke all on function gsb.activar_credencial_copias() from service_role;

grant execute on function
  api.servidor_fotos_para_borrar(integer),
  api.servidor_confirmar_borrado_foto(uuid)
  to service_role;
grant execute on function gsb.copias_tablas_sin_politica() to gsb_copias;
