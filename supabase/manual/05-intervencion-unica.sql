-- =============================================================================
-- GSB-048 · INTERVENCIÓN ÚNICA EN PRODUCCIÓN · VERSIÓN 4 · proyecto gfijpxokvfbekuqxyjgm
--
-- CÓMO EJECUTARLO (UNA SOLA VEZ):
--   Supabase → proyecto guadarrama-sin-barreras (gfijpxokvfbekuqxyjgm) → SQL Editor →
--   New query → pegar ESTE ARCHIVO COMPLETO → Run.
--
-- RESULTADO ESPERADO: una tabla de 15 filas, todas con «OK»: 14 verificaciones y, como
--   última fila, «INTERVENCIÓN COMPLETADA | OK».
--   Si aparece un ERROR, NO se ha aplicado nada (ROLLBACK completo): copiar el mensaje.
--
-- QUÉ HACE (todo o nada, en una transacción):
--   0. Comprueba la identidad del proyecto mediante una huella de datos propia de
--      gfijpxokvfbekuqxyjgm (PostgreSQL no conoce el identificador del proyecto: en todos los
--      proyectos de Supabase la base se llama «postgres»). Si no coincide, aborta.
--   1. Comprueba la cuenta 5875ea41-… (secretariageneralvxg@gmail.com), activa.
--   2. Rol «administrador» para esa cuenta (TOTP obligatorio al entrar en /gestion/). Si la
--      cuenta tenía un rol revocado, se reactiva y se limpian revocado_en y revocado_por.
--   3. Refuerzos de la revisión de la PR #5 (migración 20261203130000).
--   4. Purga diaria con pg_cron: la tarea «gsb-purga-diaria» debe quedar activa.
--   5. Verifica, ANTES del COMMIT, la seguridad y los permisos de las funciones reemplazadas
--      (permisos exactos de las migraciones 20261203100300 y 20261203110000; no se cambia
--      ningún GRANT ni REVOKE: CREATE OR REPLACE conserva la ACL),
--      y que NO cambian la configuración (plazos provisionales 365/30 sin aprobar),
--      las incidencias, las fotografías, los contactos ni el resto del equipo.
-- NO cambia los plazos de conservación ni marca su aprobación (GSB-046).
-- No crea usuarios, no envía invitaciones, no publica ni modifica incidencias.
-- =============================================================================
begin;

-- 0-1. Identidad del proyecto y cuenta (antes de cualquier cambio) ------------------
do $$
begin
  if current_database() <> 'postgres' or to_regnamespace('gsb') is null then
    raise exception 'ABORTADO: esta base no es la de Guadarrama sin barreras (falta el esquema gsb)';
  end if;
  -- Huella de gfijpxokvfbekuqxyjgm, comprobada desde fuera (seguimiento público, GSB-046):
  -- la incidencia de PRUEBA GSB-2026-000001 se recibió el 2026-12-03 13:41:11.86226 UTC.
  if not exists (select 1 from gsb.incidencias
                 where codigo_publico = 'GSB-2026-000001'
                   and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
     or not exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002') then
    raise exception 'ABORTADO: la huella de datos no coincide con el proyecto gfijpxokvfbekuqxyjgm';
  end if;
  if not exists (select 1 from auth.users
                 where id = '5875ea41-68c7-471b-a847-5ce5f0fc54af'
                   and lower(email) = 'secretariageneralvxg@gmail.com'
                   and deleted_at is null
                   and (banned_until is null or banned_until < now())) then
    raise exception 'ABORTADO: no existe la cuenta 5875ea41-… con secretariageneralvxg@gmail.com, o está borrada o bloqueada';
  end if;
end
$$;

-- Huella previa de todo lo que NO debe cambiar.
create temp table gsb_huella_inicial on commit drop as
  select (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) as incidencias,
         (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) as fotos,
         (select md5(coalesce(string_agg(c::text, '|' order by c.incidencia_id), '')) from gsb.contactos c) as contactos,
         (select md5(coalesce(string_agg(g::text, '|' order by g.clave), '')) from gsb.configuracion g) as configuracion,
         (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), ''))
            from gsb.miembros_equipo m where m.usuario_id <> '5875ea41-68c7-471b-a847-5ce5f0fc54af') as otros_miembros;

-- 2. Rol de administración --------------------------------------------------------
do $$
declare
  v_n integer;
begin
  insert into gsb.miembros_equipo (usuario_id, rol)
  values ('5875ea41-68c7-471b-a847-5ce5f0fc54af', 'administrador')
  -- Reactivación coherente con api.asignar_rol: si la cuenta estaba revocada, se limpian
  -- revocado_en y revocado_por (creado_en y creado_por se conservan).
  on conflict (usuario_id) do update set
    rol = excluded.rol, activo = true, revocado_en = null, revocado_por = null;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception 'ABORTADO: la asignación del rol afectó a % filas (se esperaba 1)', v_n;
  end if;
end
$$;

-- 3. Refuerzos de la revisión de la PR #5 (idéntico a la migración 20261203130000) -----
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

-- 4. Purga diaria con pg_cron (obligatoria: si no se puede programar, se aborta) ----
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise exception 'ABORTADO: la extensión pg_cron no está disponible en este proyecto';
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('gsb-purga-diaria', '17 3 * * *', 'select gsb.purgar_datos_caducados()');
end
$$;

-- 5. Verificaciones ANTES del COMMIT ---------------------------------------------
create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Identidad del proyecto gfijpxokvfbekuqxyjgm (huella de datos)',
       current_database() = 'postgres'
       and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000001'
                   and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
       and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002')
union all
select 2, 'Cuenta secretariageneralvxg@gmail.com (5875ea41-…) existe y está activa',
       exists (select 1 from auth.users where id = '5875ea41-68c7-471b-a847-5ce5f0fc54af'
               and lower(email) = 'secretariageneralvxg@gmail.com'
               and deleted_at is null and (banned_until is null or banned_until < now()))
union all
select 3, 'Rol administrador activo (una sola fila), sin restos de revocación',
       (select count(*) = 1 from gsb.miembros_equipo
        where usuario_id = '5875ea41-68c7-471b-a847-5ce5f0fc54af' and rol = 'administrador' and activo
          and revocado_en is null and revocado_por is null)
union all
select 4, 'Plazos provisionales sin cambios: contactos 365 y fotos 30, sin aprobar; resto de la configuración intacto',
       exists (select 1 from gsb.configuracion where clave = 'conservacion_contactos_dias'
               and valor #>> '{}' = '365' and not aprobado_por_vxg)
       and exists (select 1 from gsb.configuracion where clave = 'conservacion_fotos_rechazadas_dias'
                   and valor #>> '{}' = '30' and not aprobado_por_vxg)
       and (select md5(coalesce(string_agg(g::text, '|' order by g.clave), '')) from gsb.configuracion g)
           = (select configuracion from gsb_huella_inicial)
union all
select 5, 'marcar_sin_foto: refuerzo, SECURITY DEFINER y search_path vacío',
       pg_get_functiondef(p.oid) like '%pendientes de moderar%'
       and p.prosecdef and p.proconfig = array['search_path=""'] and p.proacl is not null
  from pg_proc p where p.oid = 'api.marcar_sin_foto(uuid, text)'::regprocedure
union all
select 6, 'marcar_sin_foto: solo authenticated (no anon, service_role ni PUBLIC; ACL exacta)',
       has_function_privilege('authenticated', p.oid, 'execute')
       and not has_function_privilege('anon', p.oid, 'execute')
       and not has_function_privilege('service_role', p.oid, 'execute')
       and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
       and (select array_agg(distinct a.grantee::regrole::text) from aclexplode(p.proacl) a
            where a.grantee <> p.proowner) = array['authenticated']
  from pg_proc p where p.oid = 'api.marcar_sin_foto(uuid, text)'::regprocedure
union all
select 7, 'servidor_registrar_incidencia: bloqueo, SECURITY DEFINER y search_path vacío',
       pg_get_functiondef(p.oid) like '%pg_advisory_xact_lock%'
       and p.prosecdef and p.proconfig = array['search_path=""'] and p.proacl is not null
  from pg_proc p where p.oid = 'api.servidor_registrar_incidencia(text, text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean)'::regprocedure
union all
select 8, 'servidor_registrar_incidencia: solo service_role (no anon, authenticated ni PUBLIC; ACL exacta)',
       has_function_privilege('service_role', p.oid, 'execute')
       and not has_function_privilege('anon', p.oid, 'execute')
       and not has_function_privilege('authenticated', p.oid, 'execute')
       and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
       and (select array_agg(distinct a.grantee::regrole::text) from aclexplode(p.proacl) a
            where a.grantee <> p.proowner) = array['service_role']
  from pg_proc p where p.oid = 'api.servidor_registrar_incidencia(text, text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean)'::regprocedure
union all
select 9, 'purgar_datos_caducados: incluye la huella de envíos, SECURITY DEFINER y search_path vacío',
       pg_get_functiondef(p.oid) like '%envios_recientes%'
       and p.prosecdef and p.proconfig = array['search_path=""'] and p.proacl is not null
  from pg_proc p where p.oid = 'gsb.purgar_datos_caducados()'::regprocedure
union all
select 10, 'purgar_datos_caducados: solo service_role (no anon, authenticated ni PUBLIC; ACL exacta)',
       has_function_privilege('service_role', p.oid, 'execute')
       and not has_function_privilege('anon', p.oid, 'execute')
       and not has_function_privilege('authenticated', p.oid, 'execute')
       and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
       and (select array_agg(distinct a.grantee::regrole::text) from aclexplode(p.proacl) a
            where a.grantee <> p.proowner) = array['service_role']
  from pg_proc p where p.oid = 'gsb.purgar_datos_caducados()'::regprocedure
union all
select 11, 'pg_cron instalado',
       exists (select 1 from pg_extension where extname = 'pg_cron')
union all
select 12, 'Tarea gsb-purga-diaria única, programada (03:17 UTC), activa y en esta base',
       (select count(*) = 1 from cron.job where jobname = 'gsb-purga-diaria')
       and exists (select 1 from cron.job where jobname = 'gsb-purga-diaria'
                   and schedule = '17 3 * * *' and command = 'select gsb.purgar_datos_caducados()'
                   and active and database = current_database())
union all
select 13, 'Incidencias, fotografías y contactos sin ningún cambio',
       (select (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) = h.incidencias
           and (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) = h.fotos
           and (select md5(coalesce(string_agg(c::text, '|' order by c.incidencia_id), '')) from gsb.contactos c) = h.contactos
        from gsb_huella_inicial h)
union all
select 14, 'Resto de miembros del equipo sin cambios',
       (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), ''))
          from gsb.miembros_equipo m where m.usuario_id <> '5875ea41-68c7-471b-a847-5ce5f0fc54af')
       = (select otros_miembros from gsb_huella_inicial);

do $$
declare
  v_fallos text;
  v_total integer;
begin
  select count(*), string_agg(orden || '. ' || comprobacion, '; ' order by orden) filter (where ok is not true)
  into v_total, v_fallos from gsb_verificacion;
  if v_total <> 14 then
    raise exception 'ABORTADO: se esperaban 14 verificaciones y hay %', v_total;
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). Verificaciones fallidas: %', v_fallos;
  end if;
end
$$;

insert into gsb_verificacion values (15, 'INTERVENCIÓN COMPLETADA', true);

commit;

-- Resultado que debe verse: 15 filas, todas «OK».
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado
from gsb_verificacion order by orden;
