-- =============================================================================
-- GSB-124/131 · CONSERVACIÓN (P-44, P-45) Y CREDENCIAL DE COPIAS (P-41) · proyecto gfijpxokvfbekuqxyjgm
-- REQUISITO INDEPENDIENTE: confirmar en el panel o en la conexión el proyecto exclusivo
-- gfijpxokvfbekuqxyjgm ANTES de ejecutar. SQL solo comprueba COMPATIBILIDAD de metadatos;
-- ni el nombre postgres ni una copia idéntica de estos objetos acreditan la identidad externa.
-- La compatibilidad no depende de incidencias de prueba (eliminadas en GSB-196).
-- De las tablas se comparan columnas, tipos, nulabilidad, identidad, propietario y RLS;
-- esta huella no comprueba todas sus restricciones, índices ni políticas.
-- (Archivo GENERADO por scripts/sql-manual/generar-10.mjs: no editar a mano.)
--
-- REQUIERE AUTORIZACIÓN EXPRESA. Antes, ejecutar 11-estado-migracion-10.sql: debe decir
-- «NO APLICADA» y la fila 12, «NINGUNO».
--
-- CÓMO EJECUTARLO: Supabase → proyecto gfijpxokvfbekuqxyjgm → SQL Editor → New query → pegar ESTE
-- ARCHIVO COMPLETO → Run.
--
-- CÓMO LEER EL RESULTADO:
--   a) Tabla con todas las filas «OK» y la última «INTERVENCIÓN COMPLETADA» → aplicada.
--   b) ERROR que empieza por «ABORTADO» → ROLLBACK: no se ha aplicado nada. Copiar el mensaje.
--      NO reintentar.
--   c) Cualquier otro caso (otro error, tiempo agotado, corte, pantalla en blanco) → RESULTADO
--      INCIERTO. Ejecutar 11: dirá APLICADA o NO APLICADA. NO repetir 10 sin consultar 11.
--
-- APLICACIÓN ÚNICA: si la migración ya está APLICADA, aborta sin tocar nada. La marca
-- «aplicar_sql_10» de la auditoría guarda la huella MD5 de la migración aplicada.
--
-- QUÉ HACE (todo o nada):
--   0. Comprueba la compatibilidad estructural y bloquea la escritura en incidencias, fotos, contactos,
--      historial, equipo, configuración y auditoría (unos segundos; aborta si no lo logra en 15 s).
--   1. Exige estado previo NO APLICADA, ningún plazo de conservación aprobado y ninguna tarea
--      «gsb-purga-archivos» en pg_cron. Si no, aborta.
--   2. Aplica la migración 20261207100000 copiada LITERALMENTE.
--   3. Deja la marca «aplicar_sql_10».
--   4. Verifica ANTES del COMMIT: estado APLICADA (cuerpos MD5, permisos efectivos de todos los
--      roles, privilegios y pertenencias de gsb_copias, 1 política por tabla), plazos nuevos SIN
--      aprobar, gsb_copias SIN inicio de sesión, y que no cambian datos, equipo, MFA, roles,
--      políticas, otras funciones, configuración previa, pg_cron ni la auditoría anterior. Si algo
--      falla: ROLLBACK completo.
-- NO activa ninguna purga, NO programa nada en pg_cron, NO activa gsb_copias (sigue sin poder
-- iniciar sesión) y NO cambia roles del equipo ni MFA.
-- =============================================================================
begin;

drop table if exists pg_temp.gsb_estado_final, pg_temp.gsb_verificacion;

-- 0. Identidad y bloqueo ---------------------------------------------------------------
-- REQUISITO INDEPENDIENTE: confirmar en el panel o en la conexión el proyecto exclusivo
-- gfijpxokvfbekuqxyjgm ANTES de ejecutar. SQL solo comprueba COMPATIBILIDAD de metadatos;
-- ni el nombre postgres ni una copia idéntica de estos objetos acreditan la identidad externa.
-- La compatibilidad no depende de incidencias de prueba (eliminadas en GSB-196).
-- De las tablas se comparan columnas, tipos, nulabilidad, identidad, propietario y RLS;
-- esta huella no comprueba todas sus restricciones, índices ni políticas.
do $$
begin
  if not (select current_database() = 'postgres'
    and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
    and (select count(*) = 4 from pg_roles where rolname in ('postgres', 'anon', 'authenticated', 'service_role'))
    and not exists (
      select 1 from unnest(array['gsb.categorias', 'gsb.contadores_codigo', 'gsb.incidencias', 'gsb.incidencia_categorias', 'gsb.contactos', 'gsb.fotos', 'gsb.actuaciones', 'gsb.comprobaciones', 'gsb.historial_estados', 'gsb.intentos_seguimiento', 'gsb.envios_recientes', 'gsb.configuracion', 'gsb.miembros_equipo', 'gsb.auditoria']) t(nombre)
      left join pg_class c on c.oid = to_regclass(t.nombre)
      where c.oid is null or c.relkind <> 'r' or not c.relrowsecurity
        or c.relowner <> (select oid from pg_roles where rolname = 'postgres'))
    and not exists (
      select 1 from (values ('gsb.categorias', 'activa|pg_catalog.bool|-1|true|;creada_en|pg_catalog.timestamptz|-1|true|;descripcion|pg_catalog.text|-1|false|;id|pg_catalog.int2|-1|true|a;nombre|pg_catalog.text|-1|true|;orden|pg_catalog.int2|-1|true|;slug|pg_catalog.text|-1|true|'),
                           ('gsb.contadores_codigo', 'anio|pg_catalog.int4|-1|true|;ultimo|pg_catalog.int4|-1|true|'),
                           ('gsb.incidencias', 'actualizada_en|pg_catalog.timestamptz|-1|true|;cerrada_en|pg_catalog.timestamptz|-1|false|;codigo_publico|pg_catalog.text|-1|true|;codigo_seguimiento_hash|pg_catalog.bytea|-1|true|;creada_en|pg_catalog.timestamptz|-1|true|;descripcion|pg_catalog.text|-1|true|;duplicada_de|pg_catalog.uuid|-1|false|;estado|gsb.estado_incidencia|-1|true|;foto_no_aportada|pg_catalog.bool|-1|true|;gravedad|pg_catalog.int2|-1|false|;id|pg_catalog.uuid|-1|true|;lat|pg_catalog.numeric|589834|true|;lng|pg_catalog.numeric|589834|true|;motivo_sin_foto|pg_catalog.text|-1|false|;nota_interna|pg_catalog.text|-1|false|;nota_publica|pg_catalog.text|-1|false|;perfiles_afectados|gsb._perfil_accesibilidad|-1|true|;publicada_en|pg_catalog.timestamptz|-1|false|;referencia_lugar|pg_catalog.text|-1|false|;solucionada_en|pg_catalog.timestamptz|-1|false|;titulo|pg_catalog.text|-1|true|'),
                           ('gsb.incidencia_categorias', 'categoria_id|pg_catalog.int2|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|'),
                           ('gsb.contactos', 'consentimiento_en|pg_catalog.timestamptz|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;email|pg_catalog.text|-1|false|;incidencia_id|pg_catalog.uuid|-1|true|;nombre|pg_catalog.text|-1|false|;telefono|pg_catalog.text|-1|false|'),
                           ('gsb.fotos', 'estado_moderacion|gsb.estado_moderacion|-1|true|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;moderada_en|pg_catalog.timestamptz|-1|false|;moderada_por|pg_catalog.uuid|-1|false|;motivo_rechazo|pg_catalog.text|-1|false|;procesada_en|pg_catalog.timestamptz|-1|false|;ruta_cuarentena|pg_catalog.text|-1|true|;ruta_publica|pg_catalog.text|-1|false|;subida_en|pg_catalog.timestamptz|-1|true|;texto_alternativo|pg_catalog.text|-1|false|;tipo|gsb.tipo_foto|-1|true|'),
                           ('gsb.actuaciones', 'acreditacion|pg_catalog.text|-1|false|;autor|gsb.autor_actuacion|-1|true|;descripcion|pg_catalog.text|-1|true|;fecha|pg_catalog.date|-1|true|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;publica|pg_catalog.bool|-1|true|;registrada_en|pg_catalog.timestamptz|-1|true|;registrada_por|pg_catalog.uuid|-1|true|'),
                           ('gsb.comprobaciones', 'comprobada_por|pg_catalog.uuid|-1|true|;fecha|pg_catalog.date|-1|true|;foto_id|pg_catalog.uuid|-1|false|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;metodo|gsb.metodo_comprobacion|-1|true|;observaciones|pg_catalog.text|-1|false|;registrada_en|pg_catalog.timestamptz|-1|true|;resultado|gsb.resultado_comprobacion|-1|true|'),
                           ('gsb.historial_estados', 'comentario|pg_catalog.text|-1|false|;creado_en|pg_catalog.timestamptz|-1|true|;estado_anterior|gsb.estado_incidencia|-1|false|;estado_nuevo|gsb.estado_incidencia|-1|true|;hash_anterior|pg_catalog.bytea|-1|false|;hash_registro|pg_catalog.bytea|-1|true|;id|pg_catalog.int8|-1|true|a;incidencia_id|pg_catalog.uuid|-1|true|;usuario_id|pg_catalog.uuid|-1|false|'),
                           ('gsb.intentos_seguimiento', 'clave_cliente|pg_catalog.bytea|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;id|pg_catalog.int8|-1|true|a'),
                           ('gsb.envios_recientes', 'clave_cliente|pg_catalog.bytea|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;id|pg_catalog.int8|-1|true|a'),
                           ('gsb.configuracion', 'actualizado_en|pg_catalog.timestamptz|-1|true|;actualizado_por|pg_catalog.uuid|-1|false|;aprobado_por_vxg|pg_catalog.bool|-1|true|;clave|pg_catalog.text|-1|true|;descripcion|pg_catalog.text|-1|true|;valor|pg_catalog.jsonb|-1|true|'),
                           ('gsb.miembros_equipo', 'activo|pg_catalog.bool|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;creado_por|pg_catalog.uuid|-1|false|;revocado_en|pg_catalog.timestamptz|-1|false|;revocado_por|pg_catalog.uuid|-1|false|;rol|gsb.rol_equipo|-1|true|;usuario_id|pg_catalog.uuid|-1|true|'),
                           ('gsb.auditoria', 'accion|pg_catalog.text|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;detalles|pg_catalog.jsonb|-1|true|;entidad|pg_catalog.text|-1|true|;entidad_id|pg_catalog.text|-1|false|;id|pg_catalog.int8|-1|true|a;rol_en_el_momento|gsb.rol_equipo|-1|false|;usuario_id|pg_catalog.uuid|-1|false|')) esperado(tabla, columnas)
      where esperado.columnas is distinct from (
        select string_agg(a.attname || '|' || n.nspname || '.' || t.typname || '|' ||
          a.atttypmod || '|' || a.attnotnull || '|' || a.attidentity::text, ';' order by a.attname collate "C")
        from pg_attribute a join pg_type t on t.oid = a.atttypid
          join pg_namespace n on n.oid = t.typnamespace
        where a.attrelid = to_regclass(esperado.tabla) and a.attnum > 0 and not a.attisdropped))
    and not exists (
      select 1 from (values ('gsb.cerrar_fotos_incidencia()', 'dce757596cacfa2a63864848d961e4bd', '{}'::text[]),
                           ('gsb.validar_cambio_incidencia()', 'bfc685d85e4d191ed914c3afe2bf2361', '{}'::text[]),
                           ('gsb.foto_publica_retirable(text)', 'f6004fd0b8182d638386a1816c6d7699', '{authenticated}'::text[]),
                           ('api.retirar_publicacion(uuid,text)', '9cde75532f6e95e07575dab6890b0ec8', '{authenticated}'::text[])) f(firma, huella, concedidas)
      left join pg_proc p on p.oid = to_regprocedure(f.firma)
      where p.oid is null or md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) <> f.huella
        or not p.prosecdef or p.proconfig is distinct from array['search_path=""']
        or p.proowner <> (select oid from pg_roles where rolname = 'postgres')
        or exists (select 1 from unnest(f.concedidas) requerido(nombre)
          left join pg_roles autorizado on autorizado.rolname = requerido.nombre
          where autorizado.oid is null or not has_function_privilege(autorizado.oid, p.oid, 'execute'))
        or exists (select 1 from pg_roles r where not r.rolsuper and r.oid <> p.proowner
          and has_function_privilege(r.oid, p.oid, 'execute')
          and not pg_has_role(r.oid, p.proowner, 'usage')
          and not exists (select 1 from pg_roles permitido where permitido.rolname = any(f.concedidas)
            and pg_has_role(r.oid, permitido.oid, 'usage'))))) then
    raise exception 'ABORTADO: metadatos incompatibles con Guadarrama sin barreras; confirmar externamente el proyecto gfijpxokvfbekuqxyjgm';
  end if;
end
$$;

-- Nadie puede escribir en estas tablas mientras dura la transacción (unos segundos). Si no se
-- obtiene el bloqueo en 15 s, se aborta sin aplicar nada.
set local lock_timeout = '15s';
lock table gsb.incidencias, gsb.fotos, gsb.contactos, gsb.historial_estados, gsb.miembros_equipo,
  gsb.configuracion, gsb.auditoria in share row exclusive mode;

-- 1. Estado previo y requisitos ----------------------------------------------------------
create temp table gsb_estado_previo on commit drop as
with
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  select current_database() = 'postgres'
    and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
    and (select count(*) = 4 from pg_roles where rolname in ('postgres', 'anon', 'authenticated', 'service_role'))
    and not exists (
      select 1 from unnest(array['gsb.categorias', 'gsb.contadores_codigo', 'gsb.incidencias', 'gsb.incidencia_categorias', 'gsb.contactos', 'gsb.fotos', 'gsb.actuaciones', 'gsb.comprobaciones', 'gsb.historial_estados', 'gsb.intentos_seguimiento', 'gsb.envios_recientes', 'gsb.configuracion', 'gsb.miembros_equipo', 'gsb.auditoria']) t(nombre)
      left join pg_class c on c.oid = to_regclass(t.nombre)
      where c.oid is null or c.relkind <> 'r' or not c.relrowsecurity
        or c.relowner <> (select oid from pg_roles where rolname = 'postgres'))
    and not exists (
      select 1 from (values ('gsb.categorias', 'activa|pg_catalog.bool|-1|true|;creada_en|pg_catalog.timestamptz|-1|true|;descripcion|pg_catalog.text|-1|false|;id|pg_catalog.int2|-1|true|a;nombre|pg_catalog.text|-1|true|;orden|pg_catalog.int2|-1|true|;slug|pg_catalog.text|-1|true|'),
                           ('gsb.contadores_codigo', 'anio|pg_catalog.int4|-1|true|;ultimo|pg_catalog.int4|-1|true|'),
                           ('gsb.incidencias', 'actualizada_en|pg_catalog.timestamptz|-1|true|;cerrada_en|pg_catalog.timestamptz|-1|false|;codigo_publico|pg_catalog.text|-1|true|;codigo_seguimiento_hash|pg_catalog.bytea|-1|true|;creada_en|pg_catalog.timestamptz|-1|true|;descripcion|pg_catalog.text|-1|true|;duplicada_de|pg_catalog.uuid|-1|false|;estado|gsb.estado_incidencia|-1|true|;foto_no_aportada|pg_catalog.bool|-1|true|;gravedad|pg_catalog.int2|-1|false|;id|pg_catalog.uuid|-1|true|;lat|pg_catalog.numeric|589834|true|;lng|pg_catalog.numeric|589834|true|;motivo_sin_foto|pg_catalog.text|-1|false|;nota_interna|pg_catalog.text|-1|false|;nota_publica|pg_catalog.text|-1|false|;perfiles_afectados|gsb._perfil_accesibilidad|-1|true|;publicada_en|pg_catalog.timestamptz|-1|false|;referencia_lugar|pg_catalog.text|-1|false|;solucionada_en|pg_catalog.timestamptz|-1|false|;titulo|pg_catalog.text|-1|true|'),
                           ('gsb.incidencia_categorias', 'categoria_id|pg_catalog.int2|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|'),
                           ('gsb.contactos', 'consentimiento_en|pg_catalog.timestamptz|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;email|pg_catalog.text|-1|false|;incidencia_id|pg_catalog.uuid|-1|true|;nombre|pg_catalog.text|-1|false|;telefono|pg_catalog.text|-1|false|'),
                           ('gsb.fotos', 'estado_moderacion|gsb.estado_moderacion|-1|true|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;moderada_en|pg_catalog.timestamptz|-1|false|;moderada_por|pg_catalog.uuid|-1|false|;motivo_rechazo|pg_catalog.text|-1|false|;procesada_en|pg_catalog.timestamptz|-1|false|;ruta_cuarentena|pg_catalog.text|-1|true|;ruta_publica|pg_catalog.text|-1|false|;subida_en|pg_catalog.timestamptz|-1|true|;texto_alternativo|pg_catalog.text|-1|false|;tipo|gsb.tipo_foto|-1|true|'),
                           ('gsb.actuaciones', 'acreditacion|pg_catalog.text|-1|false|;autor|gsb.autor_actuacion|-1|true|;descripcion|pg_catalog.text|-1|true|;fecha|pg_catalog.date|-1|true|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;publica|pg_catalog.bool|-1|true|;registrada_en|pg_catalog.timestamptz|-1|true|;registrada_por|pg_catalog.uuid|-1|true|'),
                           ('gsb.comprobaciones', 'comprobada_por|pg_catalog.uuid|-1|true|;fecha|pg_catalog.date|-1|true|;foto_id|pg_catalog.uuid|-1|false|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;metodo|gsb.metodo_comprobacion|-1|true|;observaciones|pg_catalog.text|-1|false|;registrada_en|pg_catalog.timestamptz|-1|true|;resultado|gsb.resultado_comprobacion|-1|true|'),
                           ('gsb.historial_estados', 'comentario|pg_catalog.text|-1|false|;creado_en|pg_catalog.timestamptz|-1|true|;estado_anterior|gsb.estado_incidencia|-1|false|;estado_nuevo|gsb.estado_incidencia|-1|true|;hash_anterior|pg_catalog.bytea|-1|false|;hash_registro|pg_catalog.bytea|-1|true|;id|pg_catalog.int8|-1|true|a;incidencia_id|pg_catalog.uuid|-1|true|;usuario_id|pg_catalog.uuid|-1|false|'),
                           ('gsb.intentos_seguimiento', 'clave_cliente|pg_catalog.bytea|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;id|pg_catalog.int8|-1|true|a'),
                           ('gsb.envios_recientes', 'clave_cliente|pg_catalog.bytea|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;id|pg_catalog.int8|-1|true|a'),
                           ('gsb.configuracion', 'actualizado_en|pg_catalog.timestamptz|-1|true|;actualizado_por|pg_catalog.uuid|-1|false|;aprobado_por_vxg|pg_catalog.bool|-1|true|;clave|pg_catalog.text|-1|true|;descripcion|pg_catalog.text|-1|true|;valor|pg_catalog.jsonb|-1|true|'),
                           ('gsb.miembros_equipo', 'activo|pg_catalog.bool|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;creado_por|pg_catalog.uuid|-1|false|;revocado_en|pg_catalog.timestamptz|-1|false|;revocado_por|pg_catalog.uuid|-1|false|;rol|gsb.rol_equipo|-1|true|;usuario_id|pg_catalog.uuid|-1|true|'),
                           ('gsb.auditoria', 'accion|pg_catalog.text|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;detalles|pg_catalog.jsonb|-1|true|;entidad|pg_catalog.text|-1|true|;entidad_id|pg_catalog.text|-1|false|;id|pg_catalog.int8|-1|true|a;rol_en_el_momento|gsb.rol_equipo|-1|false|;usuario_id|pg_catalog.uuid|-1|false|')) esperado(tabla, columnas)
      where esperado.columnas is distinct from (
        select string_agg(a.attname || '|' || n.nspname || '.' || t.typname || '|' ||
          a.atttypmod || '|' || a.attnotnull || '|' || a.attidentity::text, ';' order by a.attname collate "C")
        from pg_attribute a join pg_type t on t.oid = a.atttypid
          join pg_namespace n on n.oid = t.typnamespace
        where a.attrelid = to_regclass(esperado.tabla) and a.attnum > 0 and not a.attisdropped))
    and not exists (
      select 1 from (values ('gsb.cerrar_fotos_incidencia()', 'dce757596cacfa2a63864848d961e4bd', '{}'::text[]),
                           ('gsb.validar_cambio_incidencia()', 'bfc685d85e4d191ed914c3afe2bf2361', '{}'::text[]),
                           ('gsb.foto_publica_retirable(text)', 'f6004fd0b8182d638386a1816c6d7699', '{authenticated}'::text[]),
                           ('api.retirar_publicacion(uuid,text)', '9cde75532f6e95e07575dab6890b0ec8', '{authenticated}'::text[])) f(firma, huella, concedidas)
      left join pg_proc p on p.oid = to_regprocedure(f.firma)
      where p.oid is null or md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) <> f.huella
        or not p.prosecdef or p.proconfig is distinct from array['search_path=""']
        or p.proowner <> (select oid from pg_roles where rolname = 'postgres')
        or exists (select 1 from unnest(f.concedidas) requerido(nombre)
          left join pg_roles autorizado on autorizado.rolname = requerido.nombre
          where autorizado.oid is null or not has_function_privilege(autorizado.oid, p.oid, 'execute'))
        or exists (select 1 from pg_roles r where not r.rolsuper and r.oid <> p.proowner
          and has_function_privilege(r.oid, p.oid, 'execute')
          and not pg_has_role(r.oid, p.proowner, 'usage')
          and not exists (select 1 from pg_roles permitido where permitido.rolname = any(f.concedidas)
            and pg_has_role(r.oid, permitido.oid, 'usage')))) as ok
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
         (array_agg(detalles ->> 'huella_migracion' order by id desc) filter (where accion = 'aplicar_sql_10'))[1] as huella_marca,
         coalesce(bool_and(coalesce(entidad = 'migracion' and entidad_id = '20261207100000'
           and (accion <> 'aplicar_sql_10' or detalles ->> 'huella_migracion' = 'b285b736f49ddf3420236854b63ecc17'), false)), true) as marcas_ok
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
      when not base_07 or not marcas_ok then 'INESPERADO'
      when funciones_nuevas = 5 and cuerpos_aplicados and seguridad_ok and indebidos is null
           and plazos_nuevos = 2 and hay_rol and rol_ok and pol_total = n_tablas and pol_exactas = n_tablas
           and pol_otras = 0 and disparadores_ok and aplicar > revertir and n_aplicar = n_revertir + 1 then 'APLICADA'
      when funciones_nuevas = 0 and cuerpos_previos and seguridad_ok and indebidos is null
           and plazos_nuevos = 0 and not hay_rol and pol_total = 0 and disparadores_ok and aplicar <= revertir and n_aplicar = n_revertir
           then case when n_revertir > 0 then 'NO APLICADA (revertida)' else 'NO APLICADA' end
      -- Migración 10 aplicada y, DESPUÉS, la de cifrado en origen (SQL 13): estado válido y
      -- distinto; 10 y 12 no deben ejecutarse en él (GSB-148). Su detalle lo comprueba SQL 14.
      when cifrado and funciones_nuevas = 4 and cuerpos_cifrado and seguridad_ok and indebidos is null
           and plazos_nuevos = 2 and hay_rol and rol_ok_cifrado and pol_total = 0 and pol_otras = 0
           and disparadores_ok and aplicar > revertir and n_aplicar = n_revertir + 1 then 'APLICADA + CIFRADO EN ORIGEN (20261208100000)'
      else 'INESPERADO'
    end as estado
  from c
)
select v.orden, v.comprobacion, v.resultado
from e cross join lateral (values
  (1, 'Compatibilidad estructural (identidad gfijpxokvfbekuqxyjgm: verificar externamente)', case when huella_ok then 'OK' else 'FALLO' end),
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
order by v.orden;

do $$
declare
  v_estado text := (select resultado from gsb_estado_previo where orden = 99);
begin
  if v_estado = 'APLICADA' then
    raise exception 'ABORTADO (ROLLBACK completo): la migración ya está APLICADA; no se repite (aplicación única)';
  end if;
  if v_estado = 'APLICADA + CIFRADO EN ORIGEN (20261208100000)' then
    raise exception 'ABORTADO (ROLLBACK completo): la migración ya está APLICADA y también la de cifrado en origen; no se repite (aplicación única)';
  end if;
  if v_estado not in ('NO APLICADA', 'NO APLICADA (revertida)') then
    raise exception 'ABORTADO (ROLLBACK completo): el estado previo es % (ejecutar 11 y copiar la tabla)', v_estado;
  end if;
  if exists (select 1 from gsb.configuracion where clave like 'conservacion\_%' and aprobado_por_vxg) then
    raise exception 'ABORTADO (ROLLBACK completo): hay plazos de conservación aprobados (%); requiere análisis antes de aplicar',
      (select string_agg(clave, ', ') from gsb.configuracion where clave like 'conservacion\_%' and aprobado_por_vxg);
  end if;
  if to_regclass('cron.job') is not null and coalesce((xpath('/row/n/text()', query_to_xml(
       'select count(*) as n from cron.job where jobname = ''gsb-purga-archivos''', false, true, '')))[1]::text, '0') <> '0' then
    raise exception 'ABORTADO (ROLLBACK completo): ya existe la tarea gsb-purga-archivos en pg_cron';
  end if;
end
$$;

create temp table gsb_huella_inicial on commit drop as
select
  (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) as incidencias,
  (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) as fotos,
  (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from gsb.contactos x) as contactos,
  (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from gsb.historial_estados x) as historial,
  (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as miembros,
  (select md5(coalesce(string_agg(f.id::text || f.status::text || f.factor_type::text, '|' order by f.id), ''))
     from auth.mfa_factors f) as factores,
  (select md5(coalesce(string_agg(x::text, '|' order by x.clave), '')) from gsb.configuracion x
    where x.clave not in ('conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias')) as configuracion,
  (select coalesce(max(id), 0) from gsb.auditoria) as auditoria_max,
  (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria,
  (select md5(coalesce(string_agg(x.l, '|' order by x.l), '')) from (
     select p.polrelid::regclass::text || ' ' || p.polname || ' ' || p.polcmd::text || ' ' || p.polroles::text
            || ' ' || coalesce(pg_get_expr(p.polqual, p.polrelid), '')
            || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as l
     from pg_policy p where p.polname <> 'copias_lectura') x) as politicas,
  (select md5(coalesce(string_agg(r.rolname || ' ' || r.rolsuper::text || r.rolcreaterole::text || r.rolcanlogin::text
                                  || r.rolbypassrls::text || ' ' || coalesce(r.rolconfig::text, ''), '|' order by r.rolname), ''))
     from pg_roles r where r.rolname <> 'gsb_copias') as roles,
  (select md5(coalesce(string_agg(x.l, '|' order by x.l), '')) from (
     select a.rolname || '>' || b.rolname || ' ' || m.admin_option::text as l
     from pg_auth_members m join pg_roles a on a.oid = m.roleid join pg_roles b on b.oid = m.member
     where a.rolname <> 'gsb_copias' and b.rolname <> 'gsb_copias') x) as pertenencias,
  (select md5(coalesce(string_agg(p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, '') || ' ' || p.prosrc,
                                  '|' order by p.oid::regprocedure::text), ''))
     from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
      and p.proname not in ('impedir_modificacion', 'purgar_datos_caducados', 'fotos_rechazadas_caducadas',
                            'servidor_fotos_para_borrar', 'servidor_confirmar_borrado_foto',
                            'copias_tablas_sin_politica', 'activar_credencial_copias')) as otras_funciones,
  (case when to_regclass('cron.job') is null then 'sin pg_cron'
        else md5(coalesce((xpath('/row/x/text()', query_to_xml(
          'select string_agg(jobid || '' '' || jobname || '' '' || schedule || '' '' || command || '' '' || active::text, ''|'' order by jobid) as x from cron.job',
          false, true, '')))[1]::text, '')) end) as cron;

-- 2. MIGRACIÓN 20261207100000 (copia literal) ------------------------------------------
-- >>> INICIO DE LA MIGRACIÓN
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
-- <<< FIN DE LA MIGRACIÓN

-- 3. Marca de ejecución (aplicación única) ------------------------------------------------
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
values (null, null, 'aplicar_sql_10', 'migracion', '20261207100000',
        jsonb_build_object('sql', '10-conservacion-y-copias',
                           'huella_migracion', 'b285b736f49ddf3420236854b63ecc17',
                           'estado_previo', (select resultado from gsb_estado_previo where orden = 99)));

-- 4. Verificaciones (antes del COMMIT) -------------------------------------------------
create temp table gsb_estado_final on commit preserve rows as
with
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  select current_database() = 'postgres'
    and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
    and (select count(*) = 4 from pg_roles where rolname in ('postgres', 'anon', 'authenticated', 'service_role'))
    and not exists (
      select 1 from unnest(array['gsb.categorias', 'gsb.contadores_codigo', 'gsb.incidencias', 'gsb.incidencia_categorias', 'gsb.contactos', 'gsb.fotos', 'gsb.actuaciones', 'gsb.comprobaciones', 'gsb.historial_estados', 'gsb.intentos_seguimiento', 'gsb.envios_recientes', 'gsb.configuracion', 'gsb.miembros_equipo', 'gsb.auditoria']) t(nombre)
      left join pg_class c on c.oid = to_regclass(t.nombre)
      where c.oid is null or c.relkind <> 'r' or not c.relrowsecurity
        or c.relowner <> (select oid from pg_roles where rolname = 'postgres'))
    and not exists (
      select 1 from (values ('gsb.categorias', 'activa|pg_catalog.bool|-1|true|;creada_en|pg_catalog.timestamptz|-1|true|;descripcion|pg_catalog.text|-1|false|;id|pg_catalog.int2|-1|true|a;nombre|pg_catalog.text|-1|true|;orden|pg_catalog.int2|-1|true|;slug|pg_catalog.text|-1|true|'),
                           ('gsb.contadores_codigo', 'anio|pg_catalog.int4|-1|true|;ultimo|pg_catalog.int4|-1|true|'),
                           ('gsb.incidencias', 'actualizada_en|pg_catalog.timestamptz|-1|true|;cerrada_en|pg_catalog.timestamptz|-1|false|;codigo_publico|pg_catalog.text|-1|true|;codigo_seguimiento_hash|pg_catalog.bytea|-1|true|;creada_en|pg_catalog.timestamptz|-1|true|;descripcion|pg_catalog.text|-1|true|;duplicada_de|pg_catalog.uuid|-1|false|;estado|gsb.estado_incidencia|-1|true|;foto_no_aportada|pg_catalog.bool|-1|true|;gravedad|pg_catalog.int2|-1|false|;id|pg_catalog.uuid|-1|true|;lat|pg_catalog.numeric|589834|true|;lng|pg_catalog.numeric|589834|true|;motivo_sin_foto|pg_catalog.text|-1|false|;nota_interna|pg_catalog.text|-1|false|;nota_publica|pg_catalog.text|-1|false|;perfiles_afectados|gsb._perfil_accesibilidad|-1|true|;publicada_en|pg_catalog.timestamptz|-1|false|;referencia_lugar|pg_catalog.text|-1|false|;solucionada_en|pg_catalog.timestamptz|-1|false|;titulo|pg_catalog.text|-1|true|'),
                           ('gsb.incidencia_categorias', 'categoria_id|pg_catalog.int2|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|'),
                           ('gsb.contactos', 'consentimiento_en|pg_catalog.timestamptz|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;email|pg_catalog.text|-1|false|;incidencia_id|pg_catalog.uuid|-1|true|;nombre|pg_catalog.text|-1|false|;telefono|pg_catalog.text|-1|false|'),
                           ('gsb.fotos', 'estado_moderacion|gsb.estado_moderacion|-1|true|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;moderada_en|pg_catalog.timestamptz|-1|false|;moderada_por|pg_catalog.uuid|-1|false|;motivo_rechazo|pg_catalog.text|-1|false|;procesada_en|pg_catalog.timestamptz|-1|false|;ruta_cuarentena|pg_catalog.text|-1|true|;ruta_publica|pg_catalog.text|-1|false|;subida_en|pg_catalog.timestamptz|-1|true|;texto_alternativo|pg_catalog.text|-1|false|;tipo|gsb.tipo_foto|-1|true|'),
                           ('gsb.actuaciones', 'acreditacion|pg_catalog.text|-1|false|;autor|gsb.autor_actuacion|-1|true|;descripcion|pg_catalog.text|-1|true|;fecha|pg_catalog.date|-1|true|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;publica|pg_catalog.bool|-1|true|;registrada_en|pg_catalog.timestamptz|-1|true|;registrada_por|pg_catalog.uuid|-1|true|'),
                           ('gsb.comprobaciones', 'comprobada_por|pg_catalog.uuid|-1|true|;fecha|pg_catalog.date|-1|true|;foto_id|pg_catalog.uuid|-1|false|;id|pg_catalog.uuid|-1|true|;incidencia_id|pg_catalog.uuid|-1|true|;metodo|gsb.metodo_comprobacion|-1|true|;observaciones|pg_catalog.text|-1|false|;registrada_en|pg_catalog.timestamptz|-1|true|;resultado|gsb.resultado_comprobacion|-1|true|'),
                           ('gsb.historial_estados', 'comentario|pg_catalog.text|-1|false|;creado_en|pg_catalog.timestamptz|-1|true|;estado_anterior|gsb.estado_incidencia|-1|false|;estado_nuevo|gsb.estado_incidencia|-1|true|;hash_anterior|pg_catalog.bytea|-1|false|;hash_registro|pg_catalog.bytea|-1|true|;id|pg_catalog.int8|-1|true|a;incidencia_id|pg_catalog.uuid|-1|true|;usuario_id|pg_catalog.uuid|-1|false|'),
                           ('gsb.intentos_seguimiento', 'clave_cliente|pg_catalog.bytea|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;id|pg_catalog.int8|-1|true|a'),
                           ('gsb.envios_recientes', 'clave_cliente|pg_catalog.bytea|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;id|pg_catalog.int8|-1|true|a'),
                           ('gsb.configuracion', 'actualizado_en|pg_catalog.timestamptz|-1|true|;actualizado_por|pg_catalog.uuid|-1|false|;aprobado_por_vxg|pg_catalog.bool|-1|true|;clave|pg_catalog.text|-1|true|;descripcion|pg_catalog.text|-1|true|;valor|pg_catalog.jsonb|-1|true|'),
                           ('gsb.miembros_equipo', 'activo|pg_catalog.bool|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;creado_por|pg_catalog.uuid|-1|false|;revocado_en|pg_catalog.timestamptz|-1|false|;revocado_por|pg_catalog.uuid|-1|false|;rol|gsb.rol_equipo|-1|true|;usuario_id|pg_catalog.uuid|-1|true|'),
                           ('gsb.auditoria', 'accion|pg_catalog.text|-1|true|;creado_en|pg_catalog.timestamptz|-1|true|;detalles|pg_catalog.jsonb|-1|true|;entidad|pg_catalog.text|-1|true|;entidad_id|pg_catalog.text|-1|false|;id|pg_catalog.int8|-1|true|a;rol_en_el_momento|gsb.rol_equipo|-1|false|;usuario_id|pg_catalog.uuid|-1|false|')) esperado(tabla, columnas)
      where esperado.columnas is distinct from (
        select string_agg(a.attname || '|' || n.nspname || '.' || t.typname || '|' ||
          a.atttypmod || '|' || a.attnotnull || '|' || a.attidentity::text, ';' order by a.attname collate "C")
        from pg_attribute a join pg_type t on t.oid = a.atttypid
          join pg_namespace n on n.oid = t.typnamespace
        where a.attrelid = to_regclass(esperado.tabla) and a.attnum > 0 and not a.attisdropped))
    and not exists (
      select 1 from (values ('gsb.cerrar_fotos_incidencia()', 'dce757596cacfa2a63864848d961e4bd', '{}'::text[]),
                           ('gsb.validar_cambio_incidencia()', 'bfc685d85e4d191ed914c3afe2bf2361', '{}'::text[]),
                           ('gsb.foto_publica_retirable(text)', 'f6004fd0b8182d638386a1816c6d7699', '{authenticated}'::text[]),
                           ('api.retirar_publicacion(uuid,text)', '9cde75532f6e95e07575dab6890b0ec8', '{authenticated}'::text[])) f(firma, huella, concedidas)
      left join pg_proc p on p.oid = to_regprocedure(f.firma)
      where p.oid is null or md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) <> f.huella
        or not p.prosecdef or p.proconfig is distinct from array['search_path=""']
        or p.proowner <> (select oid from pg_roles where rolname = 'postgres')
        or exists (select 1 from unnest(f.concedidas) requerido(nombre)
          left join pg_roles autorizado on autorizado.rolname = requerido.nombre
          where autorizado.oid is null or not has_function_privilege(autorizado.oid, p.oid, 'execute'))
        or exists (select 1 from pg_roles r where not r.rolsuper and r.oid <> p.proowner
          and has_function_privilege(r.oid, p.oid, 'execute')
          and not pg_has_role(r.oid, p.proowner, 'usage')
          and not exists (select 1 from pg_roles permitido where permitido.rolname = any(f.concedidas)
            and pg_has_role(r.oid, permitido.oid, 'usage')))) as ok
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
         (array_agg(detalles ->> 'huella_migracion' order by id desc) filter (where accion = 'aplicar_sql_10'))[1] as huella_marca,
         coalesce(bool_and(coalesce(entidad = 'migracion' and entidad_id = '20261207100000'
           and (accion <> 'aplicar_sql_10' or detalles ->> 'huella_migracion' = 'b285b736f49ddf3420236854b63ecc17'), false)), true) as marcas_ok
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
      when not base_07 or not marcas_ok then 'INESPERADO'
      when funciones_nuevas = 5 and cuerpos_aplicados and seguridad_ok and indebidos is null
           and plazos_nuevos = 2 and hay_rol and rol_ok and pol_total = n_tablas and pol_exactas = n_tablas
           and pol_otras = 0 and disparadores_ok and aplicar > revertir and n_aplicar = n_revertir + 1 then 'APLICADA'
      when funciones_nuevas = 0 and cuerpos_previos and seguridad_ok and indebidos is null
           and plazos_nuevos = 0 and not hay_rol and pol_total = 0 and disparadores_ok and aplicar <= revertir and n_aplicar = n_revertir
           then case when n_revertir > 0 then 'NO APLICADA (revertida)' else 'NO APLICADA' end
      -- Migración 10 aplicada y, DESPUÉS, la de cifrado en origen (SQL 13): estado válido y
      -- distinto; 10 y 12 no deben ejecutarse en él (GSB-148). Su detalle lo comprueba SQL 14.
      when cifrado and funciones_nuevas = 4 and cuerpos_cifrado and seguridad_ok and indebidos is null
           and plazos_nuevos = 2 and hay_rol and rol_ok_cifrado and pol_total = 0 and pol_otras = 0
           and disparadores_ok and aplicar > revertir and n_aplicar = n_revertir + 1 then 'APLICADA + CIFRADO EN ORIGEN (20261208100000)'
      else 'INESPERADO'
    end as estado
  from c
)
select v.orden, v.comprobacion, v.resultado
from e cross join lateral (values
  (1, 'Compatibilidad estructural (identidad gfijpxokvfbekuqxyjgm: verificar externamente)', case when huella_ok then 'OK' else 'FALLO' end),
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
order by v.orden;

create temp table gsb_huella_final on commit drop as
select
  (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) as incidencias,
  (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) as fotos,
  (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from gsb.contactos x) as contactos,
  (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from gsb.historial_estados x) as historial,
  (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as miembros,
  (select md5(coalesce(string_agg(f.id::text || f.status::text || f.factor_type::text, '|' order by f.id), ''))
     from auth.mfa_factors f) as factores,
  (select md5(coalesce(string_agg(x::text, '|' order by x.clave), '')) from gsb.configuracion x
    where x.clave not in ('conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias')) as configuracion,
  (select coalesce(max(id), 0) from gsb.auditoria) as auditoria_max,
  (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria,
  (select md5(coalesce(string_agg(x.l, '|' order by x.l), '')) from (
     select p.polrelid::regclass::text || ' ' || p.polname || ' ' || p.polcmd::text || ' ' || p.polroles::text
            || ' ' || coalesce(pg_get_expr(p.polqual, p.polrelid), '')
            || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as l
     from pg_policy p where p.polname <> 'copias_lectura') x) as politicas,
  (select md5(coalesce(string_agg(r.rolname || ' ' || r.rolsuper::text || r.rolcreaterole::text || r.rolcanlogin::text
                                  || r.rolbypassrls::text || ' ' || coalesce(r.rolconfig::text, ''), '|' order by r.rolname), ''))
     from pg_roles r where r.rolname <> 'gsb_copias') as roles,
  (select md5(coalesce(string_agg(x.l, '|' order by x.l), '')) from (
     select a.rolname || '>' || b.rolname || ' ' || m.admin_option::text as l
     from pg_auth_members m join pg_roles a on a.oid = m.roleid join pg_roles b on b.oid = m.member
     where a.rolname <> 'gsb_copias' and b.rolname <> 'gsb_copias') x) as pertenencias,
  (select md5(coalesce(string_agg(p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, '') || ' ' || p.prosrc,
                                  '|' order by p.oid::regprocedure::text), ''))
     from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
      and p.proname not in ('impedir_modificacion', 'purgar_datos_caducados', 'fotos_rechazadas_caducadas',
                            'servidor_fotos_para_borrar', 'servidor_confirmar_borrado_foto',
                            'copias_tablas_sin_politica', 'activar_credencial_copias')) as otras_funciones,
  (case when to_regclass('cron.job') is null then 'sin pg_cron'
        else md5(coalesce((xpath('/row/x/text()', query_to_xml(
          'select string_agg(jobid || '' '' || jobname || '' '' || schedule || '' '' || command || '' '' || active::text, ''|'' order by jobid) as x from cron.job',
          false, true, '')))[1]::text, '')) end) as cron;

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado previo: ' || (select resultado from gsb_estado_previo where orden = 99), true, null
union all
select 2, 'Estado posterior APLICADA (consulta 11)',
       (select resultado from gsb_estado_final where orden = 99) = 'APLICADA',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 3, 'Plazos nuevos creados SIN aprobar y ningún plazo aprobado (no se activa ninguna purga)',
       (select count(*) = 2 and bool_and(not aprobado_por_vxg) from gsb.configuracion where clave in ('conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias'))
       and not exists (select 1 from gsb.configuracion where clave like 'conservacion\_%' and aprobado_por_vxg), null
union all
select 4, 'gsb_copias sin inicio de sesión (se activa aparte, con autorización)',
       not (select rolcanlogin from pg_roles where rolname = 'gsb_copias'), null
union all
select 5, 'Auditoría anterior intacta; añadida solo 1 marca',
       (select md5(coalesce(string_agg(a::text, '|' order by a.id), ''))
          from gsb.auditoria a where a.id <= (select auditoria_max from gsb_huella_inicial))
       = (select auditoria from gsb_huella_inicial)
       and (select count(*) = 1 and bool_and(accion = 'aplicar_sql_10')
            from gsb.auditoria where id > (select auditoria_max from gsb_huella_inicial)), null;

insert into gsb_verificacion
select 10 + 1, 'Incidencias, fotos, contactos e historial sin ningún cambio',
       a.incidencias = b.incidencias and a.fotos = b.fotos and a.contactos = b.contactos and a.historial = b.historial, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select 10 + 2, 'Equipo, factores MFA, roles ajenos y pertenencias sin cambios',
       a.miembros = b.miembros and a.factores = b.factores and a.roles = b.roles and a.pertenencias = b.pertenencias, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select 10 + 3, 'Resto de funciones de gsb/api, políticas ajenas y configuración previa sin cambios',
       a.otras_funciones = b.otras_funciones and a.politicas = b.politicas and a.configuracion = b.configuracion, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select 10 + 4, 'pg_cron: tareas programadas sin ningún cambio', a.cron = b.cron, b.cron
from gsb_huella_inicial a, gsb_huella_final b;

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
  if v_total <> 27 then
    raise exception 'ABORTADO (ROLLBACK completo): se esperaban 27 verificaciones y hay %', v_total;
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
