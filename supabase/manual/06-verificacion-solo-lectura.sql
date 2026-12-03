-- =============================================================================
-- GSB-036 · Verificación posterior, SOLO LECTURA (no modifica nada).
-- Ejecutar después de 05-intervencion-unica.sql. Resultado esperado: 6 filas «OK».
-- =============================================================================
select 1 as orden, 'Proyecto: base postgres' as comprobacion,
       case when current_database() = 'postgres' then 'OK' else 'FALLO' end as resultado
union all
select 2, 'Contactos 90 días y fotos rechazadas 30 días, aprobados por VXG',
       case when (select count(*) from gsb.configuracion
                  where (clave = 'conservacion_contactos_dias' and valor #>> '{}' = '90'
                         or clave = 'conservacion_fotos_rechazadas_dias' and valor #>> '{}' = '30')
                    and aprobado_por_vxg) = 2 then 'OK' else 'FALLO' end
union all
select 3, 'secretariageneralvxg@gmail.com es administrador activo',
       case when exists (select 1 from gsb.miembros_equipo m join auth.users u on u.id = m.usuario_id
                         where u.id = '5875ea41-68c7-471b-a847-5ce5f0fc54af'
                           and lower(u.email) = 'secretariageneralvxg@gmail.com'
                           and m.rol = 'administrador' and m.activo) then 'OK' else 'FALLO' end
union all
select 4, 'Tarea pg_cron gsb-purga-diaria única y activa (03:17 UTC)',
       case when (select count(*) from cron.job where jobname = 'gsb-purga-diaria'
                  and schedule = '17 3 * * *' and active) = 1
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
order by 1;
