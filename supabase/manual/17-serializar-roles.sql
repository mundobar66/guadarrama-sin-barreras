-- =============================================================================
-- GSB-199 · P-40 · SERIALIZACIÓN DE LAS OPERACIONES DE EQUIPO · proyecto gfijpxokvfbekuqxyjgm
-- (Archivo GENERADO por scripts/sql-manual/generar-17.mjs: no editar a mano.)
--
-- REQUIERE AUTORIZACIÓN EXPRESA. Antes, ejecutar 18-estado-migracion-17.sql: la fila 99 debe
-- decir «NO APLICADA».
--
-- CÓMO EJECUTARLO: Supabase → proyecto gfijpxokvfbekuqxyjgm → SQL Editor → New query → pegar ESTE
-- ARCHIVO COMPLETO → Run.
--
-- CÓMO LEER EL RESULTADO:
--   a) Tabla con las filas 1–5 «OK» y la 100 «INTERVENCIÓN COMPLETADA» → aplicada.
--   b) ERROR que empieza por «ABORTADO» → ROLLBACK: no se ha aplicado nada. Copiar el mensaje.
--   c) Cualquier otro caso → RESULTADO INCIERTO. Ejecutar 18. NO repetir 17 sin consultar 18.
--
-- QUÉ HACE (todo o nada):
--   0. Comprueba el proyecto (sin depender de incidencias concretas) y que el estado es NO APLICADA.
--   1. Bloquea las ESCRITURAS en gsb.miembros_equipo (las lecturas y la moderación siguen).
--   2. Aplica la migración 20261209100000 copiada LITERALMENTE (huella MD5 01b291c493804006fb6e4ed61ffcac2d).
--   3. Deja la marca «aplicar_sql_17» en la auditoría.
--   4. Verifica ANTES del COMMIT: estado APLICADA, equipo y MFA sin cambios, demás funciones y
--      permisos intactos, ACL de las dos funciones idéntica y auditoría anterior intacta.
-- NO cambia roles, cuentas, MFA, datos ni ninguna otra función.
-- =============================================================================
begin;

drop table if exists pg_temp.gsb_m17_resultado;
-- 0. Identidad, estado previo y bloqueo -----------------------------------------------
set local lock_timeout = '15s';
create temp table gsb_m17_previo on commit drop as
with
proyecto as (
  select current_database() = 'postgres'
         and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
         and to_regclass('gsb.miembros_equipo') is not null
         and to_regclass('gsb.copias_clave_publica') is not null as ok
),
dueno as (select c.relowner as oid from pg_class c where c.oid = to_regclass('gsb.incidencias')),
funciones (orden, firma, md5_nuevo, md5_previo) as (
  values (2, 'api.asignar_rol(uuid,text)', '26727e897a423103544a1d652a5b772e', '325d2308d1ab8f284545696cee4b0caa'),
         (3, 'api.revocar_rol(uuid)', 'ff69309f156d7d7777bcc5b95cd0c998', 'f914f602392123e961a422ad47de4a9a')
),
ef as (
  select f.*, p.oid,
         case when p.oid is null then 'NO EXISTE'
              when md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_nuevo then 'NUEVO'
              when md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_previo then 'ANTERIOR'
              else 'DESCONOCIDO' end as cuerpo,
         p.oid is not null and p.prosecdef and p.proconfig = array['search_path=""']
           and p.proowner = (select oid from dueno) as seguridad_ok,
         p.oid is not null and not has_function_privilege('anon', p.oid, 'execute')
           and has_function_privilege('authenticated', p.oid, 'execute') as permisos_ok
  from funciones f left join pg_proc p on p.oid = to_regprocedure(f.firma)
),
filas (orden, comprobacion, resultado) as (
  select 1, 'Proyecto: esquemas gsb y api, equipo y estado posterior a SQL 13',
         case when (select ok from proyecto) then 'OK' else 'FALLO' end
  union all
  select orden, 'Cuerpo de ' || firma || ' (NUEVO = migración 20261209100000)', cuerpo from ef
  union all
  select 4, 'Seguridad: SECURITY DEFINER, search_path vacío y propietario de gsb.incidencias',
         case when bool_and(seguridad_ok) then 'OK' else 'FALLO' end from ef
  union all
  select 5, 'Permisos: authenticated ejecuta y anon no',
         case when bool_and(permisos_ok) then 'OK' else 'FALLO' end from ef
)
select orden, comprobacion, resultado from filas
union all
select 99, 'ESTADO DE LA MIGRACIÓN 20261209100000 (P-40)',
       case when (select count(*) from filas where orden in (1, 4, 5) and resultado = 'OK') <> 3 then 'DESCONOCIDO'
            when (select bool_and(cuerpo = 'NUEVO') from ef) then 'APLICADA'
            when (select bool_and(cuerpo = 'ANTERIOR') from ef) then 'NO APLICADA'
            else 'DESCONOCIDO' end
order by orden;

do $$
declare
  v_estado text := (select resultado from gsb_m17_previo where orden = 99);
begin
  if (select resultado from gsb_m17_previo where orden = 1) <> 'OK' then
    raise exception 'ABORTADO: esta base no es la de Guadarrama sin barreras o no tiene SQL 13 aplicada';
  end if;
  if v_estado = 'APLICADA' then
    raise exception 'ABORTADO (ROLLBACK completo): la migración ya está APLICADA; no se repite (aplicación única)';
  end if;
  if v_estado <> 'NO APLICADA' then
    raise exception 'ABORTADO (ROLLBACK completo): el estado previo es % (ejecutar 18 y copiar la tabla)', v_estado;
  end if;
end
$$;

-- Ninguna operación de equipo mientras se cambian las funciones (las lecturas siguen).
lock table gsb.miembros_equipo in share row exclusive mode;

-- Huella de todo lo que no debe cambiar: equipo, factores MFA, demás funciones, auditoría previa.
create temp table gsb_m17_huella on commit drop as
select (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as equipo,
       (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from auth.mfa_factors f) as mfa,
       (select md5(string_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text, ''), '|' order by p.oid::regprocedure::text))
          from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
            and p.oid not in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)) as otras,
       (select string_agg(coalesce(p.proacl::text, 'NULL'), '|' order by p.oid::regprocedure::text)
          from pg_proc p where p.oid in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)) as acl,
       (select count(*) from gsb.auditoria) as auditoria,
       (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria_md5;

-- 2. Migración 20261209100000 (copia LITERAL) ---------------------------------------------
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

-- 3. Marca de la intervención -----------------------------------------------------------------
insert into gsb.auditoria (accion, entidad, entidad_id, detalles)
values ('aplicar_sql_17', 'migracion', '20261209100000', jsonb_build_object('md5_migracion', '01b291c493804006fb6e4ed61ffcac2d'));

-- 4. Verificación antes del COMMIT --------------------------------------------------------------

create temp table gsb_m17_final on commit drop as
with
proyecto as (
  select current_database() = 'postgres'
         and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
         and to_regclass('gsb.miembros_equipo') is not null
         and to_regclass('gsb.copias_clave_publica') is not null as ok
),
dueno as (select c.relowner as oid from pg_class c where c.oid = to_regclass('gsb.incidencias')),
funciones (orden, firma, md5_nuevo, md5_previo) as (
  values (2, 'api.asignar_rol(uuid,text)', '26727e897a423103544a1d652a5b772e', '325d2308d1ab8f284545696cee4b0caa'),
         (3, 'api.revocar_rol(uuid)', 'ff69309f156d7d7777bcc5b95cd0c998', 'f914f602392123e961a422ad47de4a9a')
),
ef as (
  select f.*, p.oid,
         case when p.oid is null then 'NO EXISTE'
              when md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_nuevo then 'NUEVO'
              when md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_previo then 'ANTERIOR'
              else 'DESCONOCIDO' end as cuerpo,
         p.oid is not null and p.prosecdef and p.proconfig = array['search_path=""']
           and p.proowner = (select oid from dueno) as seguridad_ok,
         p.oid is not null and not has_function_privilege('anon', p.oid, 'execute')
           and has_function_privilege('authenticated', p.oid, 'execute') as permisos_ok
  from funciones f left join pg_proc p on p.oid = to_regprocedure(f.firma)
),
filas (orden, comprobacion, resultado) as (
  select 1, 'Proyecto: esquemas gsb y api, equipo y estado posterior a SQL 13',
         case when (select ok from proyecto) then 'OK' else 'FALLO' end
  union all
  select orden, 'Cuerpo de ' || firma || ' (NUEVO = migración 20261209100000)', cuerpo from ef
  union all
  select 4, 'Seguridad: SECURITY DEFINER, search_path vacío y propietario de gsb.incidencias',
         case when bool_and(seguridad_ok) then 'OK' else 'FALLO' end from ef
  union all
  select 5, 'Permisos: authenticated ejecuta y anon no',
         case when bool_and(permisos_ok) then 'OK' else 'FALLO' end from ef
)
select orden, comprobacion, resultado from filas
union all
select 99, 'ESTADO DE LA MIGRACIÓN 20261209100000 (P-40)',
       case when (select count(*) from filas where orden in (1, 4, 5) and resultado = 'OK') <> 3 then 'DESCONOCIDO'
            when (select bool_and(cuerpo = 'NUEVO') from ef) then 'APLICADA'
            when (select bool_and(cuerpo = 'ANTERIOR') from ef) then 'NO APLICADA'
            else 'DESCONOCIDO' end
order by orden;

create temp table gsb_m17_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit drop;
insert into gsb_m17_verificacion
select 1, 'Estado posterior: APLICADA', resultado = 'APLICADA', resultado from gsb_m17_final where orden = 99
union all
select 2, 'Equipo y factores MFA sin cambios',
       h.equipo = (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m)
       and h.mfa = (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from auth.mfa_factors f), null
from gsb_m17_huella h
union all
select 3, 'Demás funciones de gsb y api sin cambios (cuerpo y permisos)',
       h.otras = (select md5(string_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text, ''), '|' order by p.oid::regprocedure::text))
          from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
            and p.oid not in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)), null
from gsb_m17_huella h
union all
select 4, 'Permisos (ACL) de asignar_rol y revocar_rol idénticos a los previos',
       h.acl = (select string_agg(coalesce(p.proacl::text, 'NULL'), '|' order by p.oid::regprocedure::text)
          from pg_proc p where p.oid in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)), h.acl
from gsb_m17_huella h
union all
select 5, 'Auditoría anterior intacta; añadida solo la marca «aplicar_sql_17»',
       (select count(*) from gsb.auditoria) = h.auditoria + 1
       and h.auditoria_md5 = (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a
                              where a.id <> (select max(id) from gsb.auditoria))
       and (select accion from gsb.auditoria order by id desc limit 1) = 'aplicar_sql_17', null
from gsb_m17_huella h;

do $$
declare
  v_fallos text;
begin
  select string_agg(orden || '. ' || comprobacion || coalesce(' [' || detalle || ']', ''), '; ' order by orden)
         filter (where ok is not true)
  into v_fallos from gsb_m17_verificacion;
  if (select count(*) from gsb_m17_verificacion) <> 5 then
    raise exception 'ABORTADO (ROLLBACK completo): se esperaban 5 verificaciones';
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). Verificaciones fallidas: %', v_fallos;
  end if;
end
$$;

insert into gsb_m17_verificacion values (100, 'INTERVENCIÓN COMPLETADA', true, null);
create temp table gsb_m17_resultado as
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_m17_verificacion;

commit;

-- Resultado (ya calculado antes del COMMIT). Todas las filas deben decir «OK».
select orden, comprobacion, resultado, detalle from gsb_m17_resultado order by orden;
