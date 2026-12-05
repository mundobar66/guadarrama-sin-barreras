-- =============================================================================
-- GSB-073/078 · P-34 Y RETIRADA DE PUBLICACIONES · VERSIÓN 3 (GSB-089) · proyecto gfijpxokvfbekuqxyjgm
-- (Archivo GENERADO por scripts/sql-manual/generar-07.mjs: no editar a mano.)
--
-- REQUIERE AUTORIZACIÓN EXPRESA. Antes, ejecutar 08-estado-migracion-07.sql: debe decir
-- «NO APLICADA». Si dice APLICADA, no hace falta ejecutar esto.
--
-- CÓMO EJECUTARLO: Supabase → proyecto guadarrama-sin-barreras (gfijpxokvfbekuqxyjgm) →
--   SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
--
-- CÓMO LEER EL RESULTADO:
--   a) Tabla con todas las filas «OK» y la última «INTERVENCIÓN COMPLETADA» → aplicada.
--   b) ERROR que empieza por «ABORTADO» → la transacción se ha deshecho (ROLLBACK): no se ha
--      aplicado nada. Copiar el mensaje completo. NO reintentar.
--   c) Cualquier otro caso (otro error, tiempo agotado, conexión cortada, pantalla en blanco)
--      → RESULTADO INCIERTO. Un error antes del COMMIT también lo deshace todo, pero si la
--      respuesta se pierde no se puede saber desde aquí si el COMMIT llegó a ejecutarse.
--      Ejecutar 08-estado-migracion-07.sql: dirá APLICADA o NO APLICADA (o INESPERADO).
--      NO volver a ejecutar 07 sin consultar antes 08.
--
-- Todas las comprobaciones críticas se hacen DENTRO de la transacción, antes del COMMIT. Después
-- del COMMIT solo se lee la tabla de resultados ya calculada (temporal y de esta sesión).
--
-- QUÉ HACE (todo o nada):
--   0. Comprueba la huella del proyecto y bloquea la escritura en incidencias, fotos, equipo y
--      auditoría mientras dura (unos segundos; si no puede bloquear en 15 s, aborta).
--   1. Exige que el estado previo (consulta 08) sea NO APLICADA o APLICADA; si es INESPERADO
--      o BASE INCORRECTA, aborta sin tocar nada.
--   2. Aplica la migración 20261205100000 copiada LITERALMENTE (disparador P-34, regularización
--      con auditoría por foto, api.retirar_publicacion y políticas de fotos-publicas).
--   3. Deja una marca «aplicar_sql_07» en la auditoría (es la prueba de que llegó al COMMIT).
--   4. Verifica, ANTES del COMMIT, con la misma consulta 08 (estado APLICADA: cuerpos MD5,
--      permisos efectivos de TODOS los roles, predicados exactos de TODAS las políticas de
--      Storage) y que no cambian incidencias, equipo, factores MFA, fotos ajenas ni la auditoría
--      anterior. Si algo falla: ROLLBACK completo.
-- No crea usuarios, no cambia roles ni MFA, no publica ni retira ninguna incidencia.
-- =============================================================================
begin;

-- Resultados de una ejecución anterior en esta misma sesión (el Editor reutiliza conexiones).
drop table if exists pg_temp.gsb_estado_final, pg_temp.gsb_verificacion;

-- 0. Identidad y bloqueo ---------------------------------------------------------------
do $$
begin
  if to_regnamespace('gsb') is null then
    raise exception 'ABORTADO: esta base no es la de Guadarrama sin barreras (falta el esquema gsb)';
  end if;
  if not (current_database() = 'postgres'
          and exists (select 1 from gsb.incidencias
                      where codigo_publico = 'GSB-2026-000001'
                        and creada_en = '2026-12-03 13:41:11.86226+00'::timestamptz)
          and exists (select 1 from gsb.incidencias where codigo_publico = 'GSB-2026-000002')) then
    raise exception 'ABORTADO: la huella de datos no coincide con el proyecto gfijpxokvfbekuqxyjgm';
  end if;
end
$$;

-- Nadie puede escribir en estas tablas mientras dura la transacción (unos segundos): las
-- comprobaciones de «sin cambios» no pueden fallar por un envío simultáneo. Si no se obtiene el
-- bloqueo en 15 s, se aborta sin aplicar nada.
set local lock_timeout = '15s';
lock table gsb.incidencias, gsb.fotos, gsb.miembros_equipo, gsb.auditoria in share row exclusive mode;

-- 1. Estado previo -----------------------------------------------------------------------
create temp table gsb_estado_previo on commit drop as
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

do $$
declare
  v_estado text := (select resultado from gsb_estado_previo where orden = 99);
begin
  if v_estado not in ('NO APLICADA', 'NO APLICADA (revertida)', 'APLICADA') then
    raise exception 'ABORTADO (ROLLBACK completo): el estado previo es % (ejecutar 08 y copiar la tabla)', v_estado;
  end if;
end
$$;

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
  (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) as fotos,
  (select count(*) from gsb_fotos_a_regularizar) as a_regularizar,
  (select coalesce(max(id), 0) from gsb.auditoria) as auditoria_max,
  (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria;

-- 2. MIGRACIÓN 20261205100000 (copia literal) ------------------------------------------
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

-- 3. Marca de ejecución --------------------------------------------------------------
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
select null, null, 'aplicar_sql_07', 'migracion', '20261205100000',
       jsonb_build_object('sql', '07-p34-y-retirada v3',
                          'estado_previo', (select resultado from gsb_estado_previo where orden = 99),
                          'fotos_regularizadas', h.a_regularizar)
from gsb_huella_inicial h;

-- 4. Verificaciones (antes del COMMIT) -------------------------------------------------
create temp table gsb_estado_final on commit preserve rows as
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

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado previo: ' || (select resultado from gsb_estado_previo where orden = 99), true, null
union all
select 2, 'Estado posterior APLICADA (consulta 08)',
       (select resultado from gsb_estado_final where orden = 99) = 'APLICADA',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 3, 'Incidencias sin ningún cambio',
       (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i)
       = (select incidencias from gsb_huella_inicial), null
union all
select 4, 'Miembros del equipo y factores MFA sin cambios',
       (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m)
       = (select miembros from gsb_huella_inicial)
       and (select md5(coalesce(string_agg(f.id::text || f.status::text || f.factor_type::text, '|' order by f.id), ''))
            from auth.mfa_factors f) = (select factores from gsb_huella_inicial), null
union all
select 5, 'Fotos ajenas sin cambios; las regularizadas, rechazadas con motivo P-34',
       (select md5(coalesce(string_agg(f::text, '|' order by f.id), ''))
          from gsb.fotos f where f.id not in (select id from gsb_fotos_a_regularizar))
       = (select fotos_ajenas from gsb_huella_inicial)
       and not exists (select 1 from gsb.fotos f join gsb_fotos_a_regularizar r on r.id = f.id
                       where f.estado_moderacion <> 'rechazada'
                          or f.motivo_rechazo not like 'Regularización P-34:%'), null
union all
select 6, 'Auditoría anterior intacta; añadidas solo ' || (select a_regularizar from gsb_huella_inicial)
          || ' filas de regularización y 1 marca',
       (select md5(coalesce(string_agg(a::text, '|' order by a.id), ''))
          from gsb.auditoria a where a.id <= (select auditoria_max from gsb_huella_inicial))
       = (select auditoria from gsb_huella_inicial)
       and (select count(*) filter (where accion = 'regularizar_foto_p34') = (select a_regularizar from gsb_huella_inicial)
                   and count(*) filter (where accion = 'aplicar_sql_07') = 1
                   and count(*) = (select a_regularizar from gsb_huella_inicial) + 1
            from gsb.auditoria where id > (select auditoria_max from gsb_huella_inicial)), null;

insert into gsb_verificacion
select 100 + orden, 'Estado posterior · ' || comprobacion,
       resultado not like 'FALLO%' and resultado <> 'INESPERADO',
       resultado
from gsb_estado_final where orden <> 99;

do $$
declare
  v_fallos text;
  v_total integer;
begin
  select count(*), string_agg(orden || '. ' || comprobacion || coalesce(' [' || detalle || ']', ''), '; ' order by orden)
         filter (where ok is not true)
  into v_total, v_fallos from gsb_verificacion;
  if v_total <> 19 then
    raise exception 'ABORTADO (ROLLBACK completo): se esperaban 19 verificaciones y hay %', v_total;
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). Verificaciones fallidas: %', v_fallos;
  end if;
end
$$;

insert into gsb_verificacion values (200, 'INTERVENCIÓN COMPLETADA', true, null);

commit;

-- Resultado (ya calculado antes del COMMIT). Todas las filas deben decir «OK».
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
