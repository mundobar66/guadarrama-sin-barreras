-- =============================================================================
-- GSB-078 (v3, GSB-089) · ESTADO DE LA MIGRACIÓN 20261205100000 · SOLO LECTURA · proyecto gfijpxokvfbekuqxyjgm
-- (Archivo GENERADO por scripts/sql-manual/generar-07.mjs: no editar a mano.)
--
-- Una única sentencia SELECT: no escribe, no bloquea y se puede ejecutar cuantas veces se quiera,
-- antes y después de 07 o de 09. SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
--
-- La última fila (99 · ESTADO) dice:
--   NO APLICADA              base correcta, migración ausente y sin restos: se puede ejecutar 07.
--   NO APLICADA (revertida)  igual, tras una reversión con 09: se puede volver a ejecutar 07.
--   APLICADA                 todo presente y correcto (incluidos permisos y predicados) y con la
--                            marca de ejecución de 07 en la auditoría: NO repetir 07.
--   INESPERADO               ni una cosa ni la otra (restos parciales, permisos o políticas
--                            distintas de las esperadas): NO ejecutar nada; copiar la tabla.
--   BASE INCORRECTA          no es el proyecto gfijpxokvfbekuqxyjgm: NO ejecutar nada.
-- La fila 10 (P-34) solo es obligatoria en el estado APLICADA.
-- =============================================================================
with
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  select (current_database() = 'postgres'
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000001'
                      and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002')) as ok
),
-- Huella del cuerpo: MD5 de prosrc con CRLF convertido en LF (el SQL Editor puede guardar CRLF,
-- GSB-088). No se normaliza nada más: cualquier otro cambio del cuerpo da FALLO.
funciones (orden, firma, md5_aplicada, md5_original, concedidas) as (
  values (1, 'gsb.cerrar_fotos_incidencia()', 'dce757596cacfa2a63864848d961e4bd', null, '{}'::text[]),
         (2, 'gsb.validar_cambio_incidencia()', 'bfc685d85e4d191ed914c3afe2bf2361', '9f8e272508116ee331f79fea5c1ae260', '{}'::text[]),
         (3, 'gsb.foto_publica_retirable(text)', 'f6004fd0b8182d638386a1816c6d7699', null, '{authenticated}'::text[]),
         (4, 'api.retirar_publicacion(uuid,text)', '9cde75532f6e95e07575dab6890b0ec8', null, '{authenticated}'::text[])
),
ef as (
  select f.*, p.oid,
         p.oid is not null as existe,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) = f.md5_aplicada
           as cuerpo_aplicado,
         p.oid is not null and md5(replace(p.prosrc, chr(13) || chr(10), chr(10)))
           is not distinct from f.md5_original as cuerpo_original,
         p.oid is not null and p.prosecdef and p.proconfig = array['search_path=""']
           and p.proowner = (select oid from dueno) as seguridad_ok
  from funciones f left join pg_proc p on p.oid = to_regprocedure(f.firma)
),
-- Permisos EFECTIVOS: cualquier rol no superusuario (incluidos los heredados y PUBLIC) que pueda
-- ejecutar la función sin ser su propietario ni miembro de un rol autorizado.
indebidos as (
  select ef.firma || ' → ' || r.rolname::text as detalle
  from ef cross join pg_roles r
  where ef.existe and not r.rolsuper and r.oid <> (select oid from dueno)
    and has_function_privilege(r.oid, ef.oid, 'execute')
    and not pg_has_role(r.oid, (select oid from dueno), 'usage')
    and not exists (select 1 from unnest(ef.concedidas) e where pg_has_role(r.oid, e, 'usage'))
  union
  select ef.firma || ' → ACL ' || case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end
  from ef join pg_proc p on p.oid = ef.oid
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where a.grantee <> p.proowner
    and (a.grantee = 0 or a.grantee::regrole::text <> all (ef.concedidas))
),
politicas as (
  select string_agg(t.linea, E'\n' order by t.linea) as todas,
         count(*) filter (where t.nombre like 'gsb_publicas_retirables_%') as nuevas
  from (
    select p.polname::text as nombre,
           case p.polrelid when 'storage.objects'::regclass then 'objects' else 'buckets' end
           || '|' || p.polname::text || '|' || p.polcmd::text || '|' || p.polpermissive::text || '|'
           || coalesce((select string_agg(coalesce(r.rolname::text, 'public'), ',' order by r.rolname)
                        from unnest(p.polroles) x left join pg_roles r on r.oid = x), '')
           || '|' || regexp_replace(regexp_replace(lower(coalesce(pg_get_expr(p.polqual, p.polrelid), '')), '[[:space:]()]', '', 'g'), 'gsb\.', '', 'g')
           || '|' || regexp_replace(regexp_replace(lower(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')), '[[:space:]()]', '', 'g'), 'gsb\.', '', 'g') as linea
    from pg_policy p
    where p.polrelid in ('storage.objects'::regclass, 'storage.buckets'::regclass)
  ) t
),
disparador as (
  select count(*) as n,
         bool_and(t.tgenabled = 'O'
                  and regexp_replace(regexp_replace(lower(coalesce(pg_get_triggerdef(t.oid), '')), '[[:space:]()]', '', 'g'), 'gsb\.', '', 'g') = 'createtriggerincidencias_cerrar_fotosafterupdateofestadoonincidenciasforeachrowwhennew.estadoisdistinctfromold.estadoexecutefunctioncerrar_fotos_incidencia') as ok
  from pg_trigger t
  where t.tgrelid = 'gsb.incidencias'::regclass and t.tgname = 'incidencias_cerrar_fotos'
),
marcas as (
  select coalesce(max(id) filter (where accion = 'aplicar_sql_07'), 0) as aplicar,
         coalesce(max(id) filter (where accion = 'revertir_sql_07'), 0) as revertir,
         count(*) filter (where accion = 'aplicar_sql_07') as n_aplicar,
         count(*) filter (where accion = 'revertir_sql_07') as n_revertir
  from gsb.auditoria where accion in ('aplicar_sql_07', 'revertir_sql_07')
),
c as (
  select
    (select ok from huella) as huella_ok,
    (select n from disparador) > 0 as hay_disparador,
    coalesce((select ok from disparador), false) as disparador_ok,
    (select count(*) from ef where existe and orden <> 2) as funciones_nuevas,
    (select cuerpo_aplicado from ef where orden = 2) as validar_aplicada,
    (select cuerpo_original from ef where orden = 2) as validar_original,
    (select bool_and(cuerpo_aplicado) from ef) as cuerpos_ok,
    (select bool_and(seguridad_ok) from ef where existe) as seguridad_ok,
    (select string_agg(detalle, '; ' order by detalle) from indebidos) as indebidos,
    (select todas from politicas) = array_to_string(array['objects|gsb_cuarentena_lectura_equipo|r|true|authenticated|bucket_id=''fotos-cuarentena''::textandes_moderador|', 'objects|gsb_publicas_retirables_borrado|d|true|authenticated|bucket_id=''fotos-publicas''::textandes_moderadorandfoto_publica_retirablename|', 'objects|gsb_publicas_retirables_lectura|r|true|authenticated|bucket_id=''fotos-publicas''::textandes_moderadorandfoto_publica_retirablename|'], chr(10)) as politicas_aplicadas,
    (select todas from politicas) = array_to_string(array['objects|gsb_cuarentena_lectura_equipo|r|true|authenticated|bucket_id=''fotos-cuarentena''::textandes_moderador|'], chr(10)) as politicas_base,
    (select nuevas from politicas) as politicas_nuevas,
    coalesce((select public from storage.buckets where id = 'fotos-publicas'), false)
      and not coalesce((select public from storage.buckets where id = 'fotos-cuarentena'), true) as buckets_ok,
    not gsb.transicion_permitida('publicada', 'rechazada') as transicion_ok,
    not exists (select 1 from gsb.fotos f join gsb.incidencias i on i.id = f.incidencia_id
                where i.estado in ('rechazada', 'duplicada')
                  and f.estado_moderacion in ('pendiente', 'aprobada')) as p34_ok,
    m.*
  from marcas m
),
e as (
  select c.*,
    (hay_disparador::int + funciones_nuevas + validar_aplicada::int + (politicas_nuevas > 0)::int) as presentes,
    case
      when not huella_ok then 'BASE INCORRECTA'
      when hay_disparador and disparador_ok and funciones_nuevas = 3 and cuerpos_ok and seguridad_ok
           and indebidos is null and politicas_aplicadas and buckets_ok and transicion_ok and p34_ok
           and aplicar > revertir then 'APLICADA'
      when not hay_disparador and funciones_nuevas = 0 and validar_original and seguridad_ok
           and indebidos is null and politicas_base and buckets_ok and transicion_ok
           then case when n_revertir > 0 then 'NO APLICADA (revertida)' else 'NO APLICADA' end
      else 'INESPERADO'
    end as estado
  from c
)
select v.orden, v.comprobacion, v.resultado
from e cross join lateral (values
  (1, 'Identidad del proyecto gfijpxokvfbekuqxyjgm (huella de datos)',
      case when huella_ok then 'OK' else 'FALLO' end),
  (2, 'Componentes de la migración 20261205100000 presentes (de 6)', presentes::text),
  (3, 'Disparador incidencias_cerrar_fotos con la definición exacta',
      case when not hay_disparador then 'AUSENTE' when disparador_ok then 'OK' else 'FALLO' end),
  (4, 'Cuerpo de las 4 funciones idéntico al de la migración (MD5)',
      case when cuerpos_ok then 'OK' when presentes = 0 and validar_original then 'AUSENTE (función original)' else 'FALLO' end),
  (5, 'SECURITY DEFINER, search_path vacío y propietario correcto',
      case when seguridad_ok then 'OK' else 'FALLO' end),
  (6, 'Permisos efectivos: ningún rol (incluidos heredados y PUBLIC) con EXECUTE indebido',
      coalesce('FALLO: ' || indebidos, 'OK')),
  (7, 'Políticas de Storage: conjunto y predicados exactos',
      case when politicas_aplicadas then 'OK (aplicadas)' when politicas_base then 'OK (estado previo)' else 'FALLO' end),
  (8, 'Buckets: fotos-publicas público y fotos-cuarentena privado',
      case when buckets_ok then 'OK' else 'FALLO' end),
  (9, 'Sigue prohibido el paso directo de publicada a rechazada',
      case when transicion_ok then 'OK' else 'FALLO' end),
  (10, 'P-34: ninguna foto pendiente ni aprobada en incidencias rechazadas o duplicadas',
      case when p34_ok then 'OK' else 'PENDIENTE' end),
  (11, 'Marcas en la auditoría (aplicar / revertir)', n_aplicar || ' / ' || n_revertir),
  (12, 'Incidencias por estado', coalesce((select string_agg(estado || ': ' || n, ', ' order by estado)
        from (select i.estado::text as estado, count(*) as n from gsb.incidencias i group by 1) z), 'ninguna')),
  (13, 'Objetos en fotos-publicas (total / de fotos rechazadas, a retirar)',
      (select count(*) from storage.objects o where o.bucket_id = 'fotos-publicas') || ' / ' ||
      (select count(*) from storage.objects o where o.bucket_id = 'fotos-publicas'
         and exists (select 1 from gsb.fotos f where f.ruta_publica = o.name and f.estado_moderacion = 'rechazada')
         and not exists (select 1 from gsb.fotos f where f.ruta_publica = o.name and f.estado_moderacion <> 'rechazada'))),
  (99, 'ESTADO', estado)
) as v (orden, comprobacion, resultado)
order by v.orden;
