-- =============================================================================
-- GSB-148 · ESTADO DE LA MIGRACIÓN 20261208100000 (CIFRADO EN ORIGEN) · SOLO LECTURA · proyecto gfijpxokvfbekuqxyjgm
-- (Archivo GENERADO por scripts/sql-manual/generar-13.mjs: no editar a mano.)
--
-- Una única sentencia SELECT: no escribe ni bloquea. Se puede ejecutar cuantas veces se quiera,
-- antes y después de 13 o de 15. SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
-- Incluye la consulta 11 completa (estado de SQL 10, fila 2).
--
-- La última fila (99 · ESTADO) dice:
--   REQUIERE SQL 10          la migración 20261207100000 no está aplicada: 13 no se puede ejecutar.
--   NO APLICADA              SQL 10 aplicada, cifrado en origen ausente y sin restos: se puede ejecutar 13.
--   NO APLICADA (revertida)  igual, tras una reversión con 15.
--   APLICADA                 todo presente y correcto, con su marca única: NO repetir 13.
--   INESPERADO               restos parciales, permisos o rol distintos de lo esperado: NO
--                            ejecutar nada; copiar la tabla.
--   BASE INCORRECTA          no es el proyecto gfijpxokvfbekuqxyjgm: NO ejecutar nada.
-- Las filas 10, 11 y 12 son informativas (inicio de sesión de gsb_copias, clave pública, pg_net/Vault).
-- =============================================================================
with
-- Estado de SQL 10 (consulta 11 completa, sin cambios): requisito de esta migración.
estado10 as (select s.resultado from (
with
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  select (current_database() = 'postgres'
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000001'
                      and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002')) as ok
),
copias as (select oid from pg_roles where rolname = 'gsb_copias'),
-- Huella del cuerpo: MD5 de prosrc con CRLF convertido en LF (GSB-089). Nada más se normaliza.
-- md5_cifrado: cuerpo tras la migración 20261208100000 (cifrado en origen, GSB-148).
funciones (orden, firma, md5_aplicada, md5_previa, md5_cifrado, secdef, concedidas) as (
  values (1, 'gsb.impedir_modificacion()', 'f7336b546f45f0ce26b89cbeddf422b3', '7aff2d6a5b221b4ec2b461e3b897f6a1', null, false, '{}'::text[]),
         (2, 'gsb.purgar_datos_caducados()', '7dda61ce602429d1ba520d8ef0340ac5', '86ecf1f7ec5b97e6e98e3fdc4cb6d6f1', null, true, '{service_role}'::text[]),
         (3, 'gsb.fotos_rechazadas_caducadas()', 'b844b81f7ba22ea21fa17797850593c8', null, null, true, '{}'::text[]),
         (4, 'api.servidor_fotos_para_borrar(integer)', '80e4328ae14e0bf17ba2826fc41aafbb', null, null, true, '{service_role}'::text[]),
         (5, 'api.servidor_confirmar_borrado_foto(uuid)', '13607523512f231691adad1af35bf895', null, null, true, '{service_role}'::text[]),
         (6, 'gsb.copias_tablas_sin_politica()', 'c05d22e4fbdf64a07991ed652748ab74', null, null, true, '{gsb_copias}'::text[]),
         (7, 'gsb.activar_credencial_copias()', '0dcd59b1710bd0cb5fa6be0e8fa94a03', null, 'd16916592acb5f82874957183ff9a33b', false, '{}'::text[])
),
ef as (
  select f.*, p.oid,
         p.oid is not null as existe,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_aplicada as cuerpo_aplicado,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) is not distinct from f.md5_previa as cuerpo_previo,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_cifrado as cuerpo_cifrado,
         p.oid is not null and p.prosecdef = f.secdef and p.proconfig = array['search_path=""']
           and p.proowner = (select oid from dueno) as seguridad_ok
  from funciones f left join pg_proc p on p.oid = to_regprocedure(f.firma)
),
-- Permisos EFECTIVOS (herencia y PUBLIC incluidos) de cualquier rol no superusuario.
indebidos as (
  select ef.firma || ' → ' || r.rolname::text as detalle
  from ef cross join pg_roles r
  where ef.existe and not r.rolsuper and r.oid <> (select oid from dueno)
    and has_function_privilege(r.oid, ef.oid, 'execute')
    and not pg_has_role(r.oid, (select oid from dueno), 'usage')
    and not exists (select 1 from pg_roles x where x.rolname = any (ef.concedidas)
                    and pg_has_role(r.oid, x.oid, 'usage'))
  union
  select ef.firma || ' → ACL ' || case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end
  from ef join pg_proc p on p.oid = ef.oid
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where a.grantee <> p.proowner
    and (a.grantee = 0 or a.grantee::regrole::text <> all (ef.concedidas))
),
tablas as (select c.oid, c.relname from pg_class c where c.relnamespace = 'gsb'::regnamespace and c.relkind in ('r', 'p')),
politicas as (
  select count(*) filter (where p.polname = 'copias_lectura') as total,
         count(*) filter (where p.polname = 'copias_lectura' and p.polcmd = 'r' and p.polpermissive
                            and p.polroles = array[(select oid from copias)]
                            and pg_get_expr(p.polqual, p.polrelid) = 'true' and p.polwithcheck is null
                            and p.polrelid in (select oid from tablas)) as exactas,
         count(*) filter (where p.polname <> 'copias_lectura' and (select oid from copias) = any (p.polroles)) as otras
  from pg_policy p
),
-- Privilegios y pertenencias de gsb_copias (solo si existe).
rol as (
  select r.*,
    (not r.rolsuper and not r.rolinherit and not r.rolcreaterole and not r.rolcreatedb
     and not r.rolreplication and not r.rolbypassrls and r.rolconnlimit = 2
     and r.rolconfig = array['default_transaction_read_only=on']) as atributos_ok,
    not exists (select 1 from pg_auth_members m where m.member = r.oid) as sin_pertenencias,
    not exists (select 1 from pg_auth_members m where m.roleid = r.oid and m.member <> (select oid from dueno)) as miembros_ok,
    has_schema_privilege(r.oid, 'gsb', 'usage') and not has_schema_privilege(r.oid, 'gsb', 'create') as esquema_ok,
    (select count(*) = (select count(*) from tablas) from tablas t where has_table_privilege(r.oid, t.oid, 'select')) as lee_todo_gsb,
    exists (select 1 from pg_class c where c.relnamespace = 'gsb'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
            and has_table_privilege(r.oid, c.oid, 'select')) as lee_alguna_gsb,
    (select string_agg(n.nspname || '.' || c.relname, ', ' order by n.nspname, c.relname)
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v', 'm', 'f') and n.nspname not in ('pg_catalog', 'information_schema')
        and has_schema_privilege(r.oid, n.oid, 'usage')
        and has_table_privilege(r.oid, c.oid, 'insert,update,delete,truncate,references,trigger')) as escritura,
    (select string_agg(n.nspname || '.' || c.relname, ', ' order by n.nspname, c.relname)
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v', 'm', 'f')
        and n.nspname in ('auth', 'storage', 'vault', 'api', 'cron', 'net', 'public', 'realtime',
                          'supabase_functions', 'supabase_migrations', 'pgsodium', 'graphql')
        and has_schema_privilege(r.oid, n.oid, 'usage') and has_table_privilege(r.oid, c.oid, 'select')) as lectura_ajena,
    (select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname, p.proname)
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('gsb', 'api') and p.prosecdef and has_schema_privilege(r.oid, n.oid, 'usage')
        and has_function_privilege(r.oid, p.oid, 'execute')
        and p.oid is distinct from to_regprocedure('gsb.copias_tablas_sin_politica()')) as funciones_ajenas,
    exists (select 1 from pg_default_acl d where d.defaclnamespace = 'gsb'::regnamespace and d.defaclobjtype = 'r'
            and exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = r.oid and a.privilege_type = 'SELECT')) as por_defecto_ok,
    exists (select 1 from pg_default_acl d where d.defaclnamespace = 'gsb'::regnamespace
            and exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = r.oid)) as por_defecto_alguno
  from pg_roles r where r.rolname = 'gsb_copias'
),
disparadores as (
  select count(*) filter (where t.tgenabled = 'O') as activos
  from pg_trigger t
  where t.tgfoid = 'gsb.impedir_modificacion()'::regprocedure
    and t.tgname in ('auditoria_solo_insercion', 'auditoria_sin_truncate', 'actuaciones_solo_insercion',
                     'comprobaciones_solo_insercion', 'historial_solo_insercion', 'historial_sin_truncate')
),
plazos as (
  select count(*) filter (where clave in ('conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias')) as nuevas,
         string_agg(clave, ', ' order by clave) filter (where aprobado_por_vxg) as aprobados,
         string_agg(replace(clave, 'conservacion_', '') || '=' || valor || case when aprobado_por_vxg then ' APROBADO' else ' sin aprobar' end,
                    ', ' order by clave) as lista
  from gsb.configuracion where clave like 'conservacion\_%'
),
marcas as (
  select coalesce(max(id) filter (where accion = 'aplicar_sql_10'), 0) as aplicar,
         coalesce(max(id) filter (where accion = 'revertir_sql_10'), 0) as revertir,
         count(*) filter (where accion = 'aplicar_sql_10') as n_aplicar,
         count(*) filter (where accion = 'revertir_sql_10') as n_revertir,
         (array_agg(detalles ->> 'huella_migracion' order by id desc) filter (where accion = 'aplicar_sql_10'))[1] as huella_marca
  from gsb.auditoria where accion in ('aplicar_sql_10', 'revertir_sql_10')
),
c as (
  select
    (select ok from huella) as huella_ok,
    to_regprocedure('api.retirar_publicacion(uuid,text)') is not null as base_07,
    to_regclass('gsb.fotos_rechazo_cierre') is not null as p37,
    (select count(*) from ef where existe and orden >= 3) as funciones_nuevas,
    (select bool_and(cuerpo_aplicado) from ef) as cuerpos_aplicados,
    (select bool_and(cuerpo_previo) from ef where orden <= 2) as cuerpos_previos,
    to_regclass('gsb.copias_clave_publica') is not null as cifrado,
    (select bool_and(case when orden <= 5 then cuerpo_aplicado when orden = 6 then not existe else cuerpo_cifrado end)
       from ef) as cuerpos_cifrado,
    (select bool_and(seguridad_ok) from ef where existe) as seguridad_ok,
    (select string_agg(detalle, '; ' order by detalle) from indebidos) as indebidos,
    (select oid from copias) is not null as hay_rol,
    p.total as pol_total, p.exactas as pol_exactas, p.otras as pol_otras,
    (select count(*) from tablas) as n_tablas,
    coalesce((select atributos_ok and sin_pertenencias and miembros_ok and esquema_ok and lee_todo_gsb
                     and escritura is null and lectura_ajena is null and funciones_ajenas is null and por_defecto_ok
              from rol), false) as rol_ok,
    (select concat_ws('; ',
       case when not atributos_ok then 'atributos' end, case when not sin_pertenencias then 'pertenece a otro rol' end,
       case when not miembros_ok then 'miembros inesperados' end, case when not esquema_ok then 'esquema gsb' end,
       case when not lee_todo_gsb then 'no lee todas las tablas de gsb' end, 'escritura: ' || escritura,
       'lectura ajena: ' || lectura_ajena, 'funciones: ' || funciones_ajenas,
       case when not por_defecto_ok then 'privilegios por defecto' end) from rol) as rol_detalle,
    coalesce((select atributos_ok and sin_pertenencias and miembros_ok and esquema_ok and not lee_alguna_gsb
                     and escritura is null and lectura_ajena is null and not por_defecto_alguno
                     and funciones_ajenas is not distinct from 'gsb.copias_clave_id, gsb.exportar_copia_cifrada, gsb.exportar_copia_fotos_esperadas'
              from rol), false) as rol_ok_cifrado,
    (select concat_ws('; ',
       case when not atributos_ok then 'atributos' end, case when not sin_pertenencias then 'pertenece a otro rol' end,
       case when not miembros_ok then 'miembros inesperados' end, case when not esquema_ok then 'esquema gsb' end,
       case when lee_alguna_gsb then 'lee tablas de gsb en claro' end, 'escritura: ' || escritura,
       'lectura ajena: ' || lectura_ajena, case when por_defecto_alguno then 'privilegios por defecto' end,
       case when funciones_ajenas is distinct from 'gsb.copias_clave_id, gsb.exportar_copia_cifrada, gsb.exportar_copia_fotos_esperadas' then 'funciones: ' || coalesce(funciones_ajenas, 'ninguna') end)
     from rol) as rol_detalle_cifrado,
    (select rolcanlogin from rol) as rol_login,
    (select activos from disparadores) = 6 as disparadores_ok,
    pl.nuevas as plazos_nuevos, pl.aprobados, pl.lista as plazos,
    m.*
  from marcas m, politicas p, plazos pl
),
e as (
  select c.*,
    case
      when not huella_ok then 'BASE INCORRECTA'
      when not base_07 then 'INESPERADO'
      when funciones_nuevas = 5 and cuerpos_aplicados and seguridad_ok and indebidos is null
           and plazos_nuevos = 2 and hay_rol and rol_ok and pol_total = n_tablas and pol_exactas = n_tablas
           and pol_otras = 0 and disparadores_ok and aplicar > revertir then 'APLICADA'
      when funciones_nuevas = 0 and cuerpos_previos and seguridad_ok and indebidos is null
           and plazos_nuevos = 0 and not hay_rol and pol_total = 0 and disparadores_ok and aplicar <= revertir
           then case when n_revertir > 0 then 'NO APLICADA (revertida)' else 'NO APLICADA' end
      -- Migración 10 aplicada y, DESPUÉS, la de cifrado en origen (SQL 13): estado válido y
      -- distinto; 10 y 12 no deben ejecutarse en él (GSB-148). Su detalle lo comprueba SQL 14.
      when cifrado and funciones_nuevas = 4 and cuerpos_cifrado and seguridad_ok and indebidos is null
           and plazos_nuevos = 2 and hay_rol and rol_ok_cifrado and pol_total = 0 and pol_otras = 0
           and disparadores_ok and aplicar > revertir then 'APLICADA + CIFRADO EN ORIGEN (20261208100000)'
      else 'INESPERADO'
    end as estado
  from c
)
select v.orden, v.comprobacion, v.resultado
from e cross join lateral (values
  (1, 'Identidad del proyecto gfijpxokvfbekuqxyjgm (huella de datos)', case when huella_ok then 'OK' else 'FALLO' end),
  (2, 'Requisito: migración 20261205100000 (SQL 07) presente', case when base_07 then 'OK' else 'FALLO' end),
  (3, 'Funciones nuevas presentes (de 5)', funciones_nuevas::text),
  (4, 'Cuerpo de las 7 funciones (MD5, CRLF→LF)',
      case when cuerpos_aplicados then 'OK (aplicadas)' when funciones_nuevas = 0 and cuerpos_previos then 'OK (estado previo)'
           when cifrado and cuerpos_cifrado then 'OK (cifrado en origen: copias_tablas_sin_politica retirada)' else 'FALLO' end),
  (5, 'SECURITY DEFINER/INVOKER, search_path vacío y propietario correcto', case when seguridad_ok then 'OK' else 'FALLO' end),
  (6, 'Permisos efectivos: ningún rol (incluidos heredados y PUBLIC) con EXECUTE indebido', coalesce('FALLO: ' || indebidos, 'OK')),
  (7, 'Rol gsb_copias: privilegios y pertenencias (solo lectura de gsb)',
      case when not hay_rol then 'AUSENTE' when rol_ok then 'OK'
           when cifrado and rol_ok_cifrado then 'OK (cifrado en origen: sin lectura de tablas, solo exportación cifrada)'
           when cifrado then 'FALLO (cifrado en origen): ' || rol_detalle_cifrado else 'FALLO: ' || rol_detalle end),
  (8, 'Rol gsb_copias: inicio de sesión', case when not hay_rol then 'AUSENTE' when rol_login then 'ACTIVADO' else 'sin activar (nologin)' end),
  (9, 'Políticas copias_lectura (exactas / tablas de gsb / otras con gsb_copias)', pol_exactas || ' / ' || n_tablas || ' / ' || pol_otras),
  (10, 'Historial y auditoría: 6 disparadores de solo inserción activos', case when disparadores_ok then 'OK' else 'FALLO' end),
  (11, 'Plazos de conservación (ninguno debe estar aprobado sin decisión de VXG)', coalesce(plazos, 'ninguno')),
  (12, 'Plazos APROBADOS', coalesce(aprobados, 'NINGUNO')),
  (13, 'pg_cron: tareas programadas (nombre, horario, activa)',
      case when to_regclass('cron.job') is null then 'pg_cron no instalado'
           else coalesce((xpath('/row/x/text()', query_to_xml(
             'select string_agg(jobname || '' ('' || schedule || '', '' || case when active then ''activa'' else ''inactiva'' end || '')'', ''; '' order by jobname) as x from cron.job',
             false, true, '')))[1]::text, 'ninguna') end),
  (14, 'Extensiones pg_net / Vault (informativo)',
      case when to_regnamespace('net') is null then 'pg_net no' else 'pg_net sí' end || ' / ' ||
      case when to_regclass('vault.secrets') is null then 'Vault no' else 'Vault sí' end),
  (15, 'Migración 20261205120000 (P-37) presente (informativo)', case when p37 then 'sí' else 'no' end),
  (16, 'Marcas en la auditoría (aplicar / revertir)', n_aplicar || ' / ' || n_revertir),
  (17, 'Huella de la migración registrada en la última marca',
      case when huella_marca is null then 'sin marca' when huella_marca = 'b285b736f49ddf3420236854b63ecc17' then 'OK b285b736f49ddf3420236854b63ecc17' else 'FALLO: ' || huella_marca end),
  (18, 'Migración posterior 20261208100000 (cifrado en origen) presente (informativo; detalle en SQL 14)',
      case when cifrado then 'sí' else 'no' end),
  (99, 'ESTADO', estado)
) as v (orden, comprobacion, resultado)
order by v.orden
) s where s.orden = 99),
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  select (current_database() = 'postgres'
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000001'
                      and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002')) as ok
),
copias as (select oid from pg_roles where rolname = 'gsb_copias'),
-- Huella del cuerpo: MD5 de prosrc con CRLF convertido en LF (GSB-089). Nada más se normaliza.
funciones (orden, firma, md5_aplicada, md5_previa, secdef, concedidas) as (
  values (1, 'gsb.establecer_clave_copias(text)', '9315b09b6495efd7358c47ae039ee456', null, false, '{}'::text[]),
         (2, 'gsb.copias_clave_id()', '45d52d154b4d630f67bef8f16778a533', null, true, '{gsb_copias}'::text[]),
         (3, 'gsb.exportar_copia_cifrada(integer)', 'b575ffa7921813713959ea031e5f496f', null, true, '{gsb_copias}'::text[]),
         (4, 'gsb.exportar_copia_fotos_esperadas()', '212674dfecfecf1b50f542852a7cebd5', null, true, '{gsb_copias}'::text[]),
         (5, 'api.servidor_foto_para_copia(text)', 'dbca2fc494757f3bbd61c2bda25cca29', null, true, '{service_role}'::text[]),
         (6, 'api.servidor_cifrar_para_copia(bytea)', 'f0a166ed45ad5f2a158388266b997e68', null, true, '{service_role}'::text[]),
         (7, 'gsb.activar_credencial_copias()', 'd16916592acb5f82874957183ff9a33b', '0dcd59b1710bd0cb5fa6be0e8fa94a03', false, '{}'::text[]),
         (8, 'gsb.copias_tablas_sin_politica()', null, 'c05d22e4fbdf64a07991ed652748ab74', true, '{gsb_copias}'::text[])
),
ef as (
  select f.*, p.oid,
         p.oid is not null as existe,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_aplicada as cuerpo_aplicado,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_previa as cuerpo_previo,
         p.oid is not null and p.prosecdef = f.secdef and p.proconfig = array['search_path=""']
           and p.proowner = (select oid from dueno) as seguridad_ok
  from funciones f left join pg_proc p on p.oid = to_regprocedure(f.firma)
),
-- Permisos EFECTIVOS (herencia y PUBLIC incluidos) de cualquier rol no superusuario.
indebidos as (
  select ef.firma || ' → ' || r.rolname::text as detalle
  from ef cross join pg_roles r
  where ef.existe and not r.rolsuper and r.oid <> (select oid from dueno)
    and has_function_privilege(r.oid, ef.oid, 'execute')
    and not pg_has_role(r.oid, (select oid from dueno), 'usage')
    and not exists (select 1 from pg_roles x where x.rolname = any (ef.concedidas)
                    and pg_has_role(r.oid, x.oid, 'usage'))
  union
  select ef.firma || ' → ACL ' || case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end
  from ef join pg_proc p on p.oid = ef.oid
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where a.grantee <> p.proowner
    and (a.grantee = 0 or a.grantee::regrole::text <> all (ef.concedidas))
),
-- Tabla de la clave pública y vista de fotos esperadas: nadie salvo la propietaria las lee.
objetos (orden, nombre, oid, rls, barrera) as (
  select 1, 'gsb.copias_clave_publica', c.oid, c.relrowsecurity, null::boolean
  from (select to_regclass('gsb.copias_clave_publica') as r) x left join pg_class c on c.oid = x.r
  union all
  select 2, 'gsb.copias_fotos_esperadas', c.oid, null, coalesce('security_barrier=true' = any (c.reloptions), false)
  from (select to_regclass('gsb.copias_fotos_esperadas') as r) x left join pg_class c on c.oid = x.r
),
acceso_objetos as (
  select o.orden, o.nombre || ' → ' || r.rolname::text as detalle
  from objetos o cross join pg_roles r
  where o.oid is not null and not r.rolsuper and r.oid <> (select oid from dueno)
    and not pg_has_role(r.oid, (select oid from dueno), 'usage')
    -- Los roles predefinidos pg_read_all_data/pg_write_all_data (y sus miembros de la plataforma)
    -- acceden a TODAS las tablas por diseño; no se excluyen nunca los roles de la API ni gsb_copias.
    and (r.rolname in ('anon', 'authenticated', 'service_role', 'authenticator', 'gsb_copias')
         or (r.rolname !~ '^pg_' and not pg_has_role(r.oid, 'pg_read_all_data', 'usage')
             and not pg_has_role(r.oid, 'pg_write_all_data', 'usage')))
    and has_table_privilege(r.oid, o.oid, 'select,insert,update,delete,truncate,references,trigger')
  union
  select o.orden, o.nombre || ' → ACL ' || case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end
  from objetos o join pg_class c on c.oid = o.oid
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
  where a.grantee <> c.relowner
  union
  select 1, 'política ' || p.polname from pg_policy p where p.polrelid = (select oid from objetos where orden = 1)
),
-- gsb_copias tras el cifrado en origen: nada en claro, solo las tres funciones de exportación.
rol as (
  select r.rolcanlogin,
    exists (select 1 from pg_class c where c.relnamespace = 'gsb'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
            and has_table_privilege(r.oid, c.oid, 'select')) as lee_alguna_gsb,
    (select count(*) from pg_policy p where r.oid = any (p.polroles)) as politicas,
    exists (select 1 from pg_default_acl d where d.defaclnamespace = 'gsb'::regnamespace
            and exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = r.oid)) as por_defecto,
    (select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname, p.proname)
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('gsb', 'api') and p.prosecdef and has_schema_privilege(r.oid, n.oid, 'usage')
        and has_function_privilege(r.oid, p.oid, 'execute')) as funciones
  from pg_roles r where r.rolname = 'gsb_copias'
),
clave as (
  select case when (select oid from objetos where orden = 1) is null then 'tabla ausente'
              else coalesce((xpath('/row/x/text()', query_to_xml(
                'select max(''establecida: '' || clave_id || '' ('' || to_char(establecida_en at time zone ''UTC'', ''YYYY-MM-DD HH24:MI'') || '' UTC)'') as x from gsb.copias_clave_publica',
                false, true, '')))[1]::text, 'sin establecer') end as texto
),
marcas as (
  select coalesce(max(id) filter (where accion = 'aplicar_sql_13'), 0) as aplicar,
         coalesce(max(id) filter (where accion = 'revertir_sql_13'), 0) as revertir,
         count(*) filter (where accion = 'aplicar_sql_13') as n_aplicar,
         count(*) filter (where accion = 'revertir_sql_13') as n_revertir,
         (array_agg(detalles ->> 'huella_migracion' order by id desc) filter (where accion = 'aplicar_sql_13'))[1] as huella_marca
  from gsb.auditoria where accion in ('aplicar_sql_13', 'revertir_sql_13')
),
c as (
  select
    (select ok from huella) as huella_ok,
    (select resultado from estado10) as estado10,
    (select count(*) from ef where existe and orden <= 6) as funciones_nuevas,
    (select bool_and(case when orden <= 7 then cuerpo_aplicado else not existe end) from ef) as cuerpos_aplicados,
    (select bool_and(case when orden <= 6 then not existe else cuerpo_previo end) from ef) as cuerpos_previos,
    (select bool_and(seguridad_ok) from ef where existe) as seguridad_ok,
    (select string_agg(detalle, '; ' order by detalle) from indebidos) as indebidos,
    (select oid from objetos where orden = 1) is not null as hay_tabla,
    (select oid from objetos where orden = 2) is not null as hay_vista,
    coalesce((select rls from objetos where orden = 1), false) as tabla_rls,
    coalesce((select barrera from objetos where orden = 2), false) as vista_barrera,
    (select string_agg(detalle, '; ' order by detalle) from acceso_objetos where orden = 1) as acceso_tabla,
    (select string_agg(detalle, '; ' order by detalle) from acceso_objetos where orden = 2) as acceso_vista,
    (select oid from copias) is not null as hay_rol,
    coalesce((select not lee_alguna_gsb and politicas = 0 and not por_defecto
                     and funciones is not distinct from 'gsb.copias_clave_id, gsb.exportar_copia_cifrada, gsb.exportar_copia_fotos_esperadas' from rol), false) as rol_ok,
    coalesce((select lee_alguna_gsb from rol), false) as rol_lee,
    (select concat_ws('; ', case when lee_alguna_gsb then 'lee tablas de gsb en claro' end,
                      case when politicas > 0 then politicas || ' políticas' end,
                      case when por_defecto then 'privilegios por defecto' end,
                      'funciones: ' || coalesce(funciones, 'ninguna')) from rol) as rol_detalle,
    (select rolcanlogin from rol) as rol_login,
    (select texto from clave) as clave,
    m.*
  from marcas m
),
e as (
  select c.*,
    case
      when not huella_ok then 'BASE INCORRECTA'
      when estado10 in ('NO APLICADA', 'NO APLICADA (revertida)') and funciones_nuevas = 0 and not hay_tabla
           and not hay_vista then 'REQUIERE SQL 10'
      when estado10 = 'APLICADA' and funciones_nuevas = 0 and cuerpos_previos and not hay_tabla and not hay_vista
           and seguridad_ok and indebidos is null and aplicar <= revertir
           then case when n_revertir > 0 then 'NO APLICADA (revertida)' else 'NO APLICADA' end
      when estado10 = 'APLICADA + CIFRADO EN ORIGEN (20261208100000)' and funciones_nuevas = 6 and cuerpos_aplicados and seguridad_ok
           and indebidos is null and hay_tabla and tabla_rls and acceso_tabla is null and hay_vista
           and vista_barrera and acceso_vista is null and hay_rol and rol_ok and aplicar > revertir then 'APLICADA'
      else 'INESPERADO'
    end as estado
  from c
)
select v.orden, v.comprobacion, v.resultado
from e cross join lateral (values
  (1, 'Identidad del proyecto gfijpxokvfbekuqxyjgm (huella de datos)', case when huella_ok then 'OK' else 'FALLO' end),
  (2, 'Requisito: estado de la migración 20261207100000 (consulta 11)', estado10),
  (3, 'Funciones nuevas presentes (de 6)', funciones_nuevas::text),
  (4, 'Cuerpo de las 8 funciones (MD5, CRLF→LF)',
      case when cuerpos_aplicados then 'OK (aplicadas; copias_tablas_sin_politica retirada)'
           when cuerpos_previos then 'OK (estado de SQL 10)' else 'FALLO' end),
  (5, 'SECURITY DEFINER/INVOKER, search_path vacío y propietario correcto', case when seguridad_ok then 'OK' else 'FALLO' end),
  (6, 'Permisos efectivos: ningún rol (incluidos heredados y PUBLIC) con EXECUTE indebido', coalesce('FALLO: ' || indebidos, 'OK')),
  (7, 'Tabla gsb.copias_clave_publica: RLS, sin políticas y sin privilegios de otros roles',
      case when not hay_tabla then 'AUSENTE' when tabla_rls and acceso_tabla is null then 'OK'
           else 'FALLO: ' || concat_ws('; ', case when not tabla_rls then 'sin RLS' end, acceso_tabla) end),
  (8, 'Vista gsb.copias_fotos_esperadas: security_barrier y sin privilegios de otros roles',
      case when not hay_vista then 'AUSENTE' when vista_barrera and acceso_vista is null then 'OK'
           else 'FALLO: ' || concat_ws('; ', case when not vista_barrera then 'sin security_barrier' end, acceso_vista) end),
  (9, 'Rol gsb_copias: sin lectura en claro; solo gsb.copias_clave_id, gsb.exportar_copia_cifrada, gsb.exportar_copia_fotos_esperadas',
      case when not hay_rol then 'AUSENTE' when rol_ok then 'OK'
           when funciones_nuevas = 0 and rol_lee then 'lectura de tablas en claro (estado de SQL 10)'
           else 'FALLO: ' || rol_detalle end),
  (10, 'Rol gsb_copias: inicio de sesión', case when not hay_rol then 'AUSENTE' when rol_login then 'ACTIVADO' else 'sin activar (nologin)' end),
  (11, 'Clave pública de copias (identificador público, no secreto)', clave),
  (12, 'Extensiones pg_net / Vault (informativo)',
      case when to_regnamespace('net') is null then 'pg_net no' else 'pg_net sí' end || ' / ' ||
      case when to_regclass('vault.secrets') is null then 'Vault no' else 'Vault sí' end),
  (13, 'Marcas en la auditoría (aplicar / revertir)', n_aplicar || ' / ' || n_revertir),
  (14, 'Huella de la migración registrada en la última marca',
      case when huella_marca is null then 'sin marca' when huella_marca = 'ed6b7eaf7f5acc9e4809117a445eea4a' then 'OK ed6b7eaf7f5acc9e4809117a445eea4a' else 'FALLO: ' || huella_marca end),
  (99, 'ESTADO', estado)
) as v (orden, comprobacion, resultado)
order by v.orden;
