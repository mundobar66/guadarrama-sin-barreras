-- =============================================================================
-- GSB-048 · Verificación posterior, SOLO LECTURA (no modifica nada).
-- Ejecutar después de 05-intervencion-unica.sql (versión 4). Resultado esperado: 8 filas «OK».
-- =============================================================================
select 1 as orden, 'Identidad del proyecto gfijpxokvfbekuqxyjgm (huella de datos)' as comprobacion,
       case when current_database() = 'postgres'
             and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000001'
                         and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
             and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002')
            then 'OK' else 'FALLO' end as resultado
union all
select 2, 'Plazos provisionales: contactos 365 y fotos rechazadas 30, SIN aprobar por VXG',
       case when (select count(*) from gsb.configuracion
                  where (clave = 'conservacion_contactos_dias' and valor #>> '{}' = '365'
                         or clave = 'conservacion_fotos_rechazadas_dias' and valor #>> '{}' = '30')
                    and not aprobado_por_vxg) = 2 then 'OK' else 'FALLO' end
union all
select 3, 'secretariageneralvxg@gmail.com es administrador activo, sin restos de revocación',
       case when exists (select 1 from gsb.miembros_equipo m join auth.users u on u.id = m.usuario_id
                         where u.id = '5875ea41-68c7-471b-a847-5ce5f0fc54af'
                           and lower(u.email) = 'secretariageneralvxg@gmail.com'
                           and m.rol = 'administrador' and m.activo
                           and m.revocado_en is null and m.revocado_por is null) then 'OK' else 'FALLO' end
union all
select 4, 'Tarea pg_cron gsb-purga-diaria única y activa (03:17 UTC)',
       case when (select count(*) from cron.job where jobname = 'gsb-purga-diaria'
                  and schedule = '17 3 * * *' and command = 'select gsb.purgar_datos_caducados()'
                  and active and database = current_database()) = 1
             and (select count(*) from cron.job where jobname = 'gsb-purga-diaria') = 1
            then 'OK' else 'FALLO' end
union all
select 5, 'GSB-2026-000001 y 000002 siguen pendientes de revisión',
       case when (select count(*) from gsb.incidencias
                  where codigo_publico in ('GSB-2026-000001', 'GSB-2026-000002')
                    and estado = 'pendiente_revision') = 2 then 'OK' else 'FALLO' end
union all
select 6, 'Ninguna incidencia publicada',
       case when not exists (select 1 from gsb.incidencias where estado <> 'pendiente_revision')
            then 'OK' else 'FALLO' end
union all
select 7, 'Funciones reforzadas presentes (marcar_sin_foto, registro con bloqueo, purga de envíos)',
       case when pg_get_functiondef('api.marcar_sin_foto(uuid, text)'::regprocedure) like '%pendientes de moderar%'
             and pg_get_functiondef('gsb.purgar_datos_caducados()'::regprocedure) like '%envios_recientes%'
             and exists (select 1 from pg_proc where proname = 'servidor_registrar_incidencia'
                         and pronamespace = 'api'::regnamespace
                         and pg_get_functiondef(oid) like '%pg_advisory_xact_lock%')
            then 'OK' else 'FALLO' end
union all
select 8, 'Permisos exactos: marcar_sin_foto solo authenticated; registro y purga solo service_role',
       case when (select bool_and(
                    (select array_agg(distinct a.grantee::regrole::text) from aclexplode(p.proacl) a
                     where a.grantee <> p.proowner)
                    = case when p.proname = 'marcar_sin_foto' then array['authenticated']
                           else array['service_role'] end)
                    and count(*) = 3
                  from pg_proc p
                  where p.oid in ('api.marcar_sin_foto(uuid, text)'::regprocedure,
                                  'gsb.purgar_datos_caducados()'::regprocedure)
                     or (p.proname = 'servidor_registrar_incidencia' and p.pronamespace = 'api'::regnamespace))
            then 'OK' else 'FALLO' end
order by 1;
