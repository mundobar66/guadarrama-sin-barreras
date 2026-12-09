-- =============================================================================
-- GSB-199 · P-40 · ESTADO DE LA MIGRACIÓN 20261209100000 (serialización de roles) · SOLO LECTURA
-- (Archivo GENERADO por scripts/sql-manual/generar-17.mjs: no editar a mano.)
--
-- No modifica nada. Supabase → SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
-- La fila 99 dice APLICADA, NO APLICADA o DESCONOCIDO. Copiar la tabla completa.
-- =============================================================================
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
