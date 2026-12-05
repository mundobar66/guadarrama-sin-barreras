#!/usr/bin/env node
/**
 * GSB-078 · Genera los SQL manuales de la migración 20261205100000 (P-34 y retirada):
 *
 *   supabase/manual/07-p34-y-retirada.sql        aplicación (todo o nada, verificada antes del COMMIT)
 *   supabase/manual/08-estado-migracion-07.sql   consulta independiente de SOLO LECTURA
 *   supabase/manual/09-reversion-07.sql          reversión de emergencia (sin tocar datos ni auditoría)
 *
 * Los tres comparten la misma consulta de estado (08), de modo que «aplicada» significa lo mismo
 * en todos. Las huellas MD5 de los cuerpos de las funciones se calculan aquí a partir de las
 * migraciones, para que el SQL manual nunca se desincronice de ellas.
 *
 * Uso: node scripts/sql-manual/generar-07.mjs [--comprobar]
 *   --comprobar  no escribe nada; falla si los archivos del repositorio no están al día.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const leer = (r) => readFileSync(join(raiz, r), 'utf8');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');

export const MIGRACION = 'supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql';
const ORIGINAL = 'supabase/migrations/20261203100100_incidencias.sql';
export const SALIDAS = {
  aplicar: 'supabase/manual/07-p34-y-retirada.sql',
  estado: 'supabase/manual/08-estado-migracion-07.sql',
  revertir: 'supabase/manual/09-reversion-07.sql',
};

/**
 * Texto entre los delimitadores $$ de la función (lo que PostgreSQL guarda en pg_proc.prosrc), con
 * los finales de línea CRLF convertidos en LF (GSB-088/089). Es la ÚNICA normalización: un CR
 * suelto, un espacio o cualquier otro cambio sigue alterando la huella.
 */
function cuerpo(sql, cabecera) {
  const i = sql.indexOf(cabecera);
  if (i < 0) throw new Error(`No se encuentra «${cabecera}»`);
  const a = sql.indexOf('$$', i) + 2;
  return sql.slice(a, sql.indexOf('$$', a)).replace(/\r\n/g, '\n');
}

/** Sentencia CREATE completa (hasta el «$$;» que la cierra). */
function sentencia(sql, cabecera) {
  const i = sql.indexOf(cabecera);
  const a = sql.indexOf('$$', i) + 2;
  const fin = sql.indexOf('$$;', a) + 3;
  return sql.slice(i, fin);
}

export function generar() {
  const mig = leer(MIGRACION);
  const orig = leer(ORIGINAL);
  const cab = {
    cerrar: 'create or replace function gsb.cerrar_fotos_incidencia()',
    validar: 'create or replace function gsb.validar_cambio_incidencia()',
    retirable: 'create or replace function gsb.foto_publica_retirable(',
    retirar: 'create or replace function api.retirar_publicacion(',
  };
  const h = {
    cerrar: md5(cuerpo(mig, cab.cerrar)),
    validarNueva: md5(cuerpo(mig, cab.validar)),
    validarOriginal: md5(cuerpo(orig, cab.validar)),
    retirable: md5(cuerpo(mig, cab.retirable)),
    retirar: md5(cuerpo(mig, cab.retirar)),
  };
  const validarOriginal = sentencia(orig, cab.validar);

  // Forma normalizada (minúsculas, sin espacios, sin paréntesis y sin el prefijo «gsb.») de los
  // predicados y del disparador, tal como los devuelve PostgreSQL (pg_get_expr, pg_get_triggerdef).
  const N = (x) =>
    `regexp_replace(regexp_replace(lower(coalesce(${x}, '')), '[[:space:]()]', '', 'g'), 'gsb\\.', '', 'g')`;
  const pol = (tabla, nombre, cmd, qual) => `${tabla}|${nombre}|${cmd}|true|authenticated|${qual}|`;
  const POL_BASE = [
    pol(
      'objects',
      'gsb_cuarentena_lectura_equipo',
      'r',
      "bucket_id='fotos-cuarentena'::textandes_moderador",
    ),
  ];
  const qualPublicas =
    "bucket_id='fotos-publicas'::textandes_moderadorandfoto_publica_retirablename";
  const POL_NUEVAS = [
    ...POL_BASE,
    pol('objects', 'gsb_publicas_retirables_borrado', 'd', qualPublicas),
    pol('objects', 'gsb_publicas_retirables_lectura', 'r', qualPublicas),
  ];
  // Lista esperada SIN saltos de línea literales en el SQL: si el archivo se pega con CRLF, un
  // literal de varias líneas incluiría los CR y no coincidiría con el string_agg (GSB-089).
  const lista = (xs) =>
    `array_to_string(array[${xs.map((x) => `'${x.replaceAll("'", "''")}'`).join(', ')}], chr(10))`;
  const DISPARADOR =
    'createtriggerincidencias_cerrar_fotosafterupdateofestadoonincidenciasforeachrowwhennew.estadoisdistinctfromold.estadoexecutefunctioncerrar_fotos_incidencia';

  const consulta = `with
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
  values (1, 'gsb.cerrar_fotos_incidencia()', '${h.cerrar}', null, '{}'::text[]),
         (2, 'gsb.validar_cambio_incidencia()', '${h.validarNueva}', '${h.validarOriginal}', '{}'::text[]),
         (3, 'gsb.foto_publica_retirable(text)', '${h.retirable}', null, '{authenticated}'::text[]),
         (4, 'api.retirar_publicacion(uuid,text)', '${h.retirar}', null, '{authenticated}'::text[])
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
  select string_agg(t.linea, E'\\n' order by t.linea) as todas,
         count(*) filter (where t.nombre like 'gsb_publicas_retirables_%') as nuevas
  from (
    select p.polname::text as nombre,
           case p.polrelid when 'storage.objects'::regclass then 'objects' else 'buckets' end
           || '|' || p.polname::text || '|' || p.polcmd::text || '|' || p.polpermissive::text || '|'
           || coalesce((select string_agg(coalesce(r.rolname::text, 'public'), ',' order by r.rolname)
                        from unnest(p.polroles) x left join pg_roles r on r.oid = x), '')
           || '|' || ${N('pg_get_expr(p.polqual, p.polrelid)')}
           || '|' || ${N('pg_get_expr(p.polwithcheck, p.polrelid)')} as linea
    from pg_policy p
    where p.polrelid in ('storage.objects'::regclass, 'storage.buckets'::regclass)
  ) t
),
disparador as (
  select count(*) as n,
         bool_and(t.tgenabled = 'O'
                  and ${N('pg_get_triggerdef(t.oid)')} = '${DISPARADOR}') as ok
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
    (select todas from politicas) = ${lista(POL_NUEVAS)} as politicas_aplicadas,
    (select todas from politicas) = ${lista(POL_BASE)} as politicas_base,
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
order by v.orden`;

  const identidad = `do $$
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
$$;`;

  const bloqueo = `-- Nadie puede escribir en estas tablas mientras dura la transacción (unos segundos): las
-- comprobaciones de «sin cambios» no pueden fallar por un envío simultáneo. Si no se obtiene el
-- bloqueo en 15 s, se aborta sin aplicar nada.
set local lock_timeout = '15s';
lock table gsb.incidencias, gsb.fotos, gsb.miembros_equipo, gsb.auditoria in share row exclusive mode;`;

  const huellaPrevia = `create temp table gsb_huella_inicial on commit drop as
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
  (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria;`;

  const abortarSi = (tabla, total, motivo) => `do $$
declare
  v_fallos text;
  v_total integer;
begin
  select count(*), string_agg(orden || '. ' || comprobacion || coalesce(' [' || detalle || ']', ''), '; ' order by orden)
         filter (where ok is not true)
  into v_total, v_fallos from ${tabla};
  if v_total <> ${total} then
    raise exception 'ABORTADO (ROLLBACK completo): se esperaban ${total} verificaciones y hay %', v_total;
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). ${motivo}: %', v_fallos;
  end if;
end
$$;`;

  const comprobacionesComunes = (tabla) => `insert into ${tabla}
select 100 + orden, 'Estado posterior · ' || comprobacion,
       resultado not like 'FALLO%' and resultado <> 'INESPERADO',
       resultado
from gsb_estado_final where orden <> 99;`;

  const fecha = '-- (Archivo GENERADO por scripts/sql-manual/generar-07.mjs: no editar a mano.)';

  // ------------------------------------------------------------------ 08 · solo lectura
  const sql08 = `-- =============================================================================
-- GSB-078 (v3, GSB-089) · ESTADO DE LA MIGRACIÓN 20261205100000 · SOLO LECTURA · proyecto gfijpxokvfbekuqxyjgm
${fecha}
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
${consulta};
`;

  // ------------------------------------------------------------------ 07 · aplicación
  const sql07 = `-- =============================================================================
-- GSB-073/078 · P-34 Y RETIRADA DE PUBLICACIONES · VERSIÓN 3 (GSB-089) · proyecto gfijpxokvfbekuqxyjgm
${fecha}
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
${identidad}

${bloqueo}

-- 1. Estado previo -----------------------------------------------------------------------
create temp table gsb_estado_previo on commit drop as
${consulta};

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

${huellaPrevia}

-- 2. MIGRACIÓN 20261205100000 (copia literal) ------------------------------------------
-- >>> INICIO DE LA MIGRACIÓN
${mig}-- <<< FIN DE LA MIGRACIÓN

-- 3. Marca de ejecución --------------------------------------------------------------
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
select null, null, 'aplicar_sql_07', 'migracion', '20261205100000',
       jsonb_build_object('sql', '07-p34-y-retirada v3',
                          'estado_previo', (select resultado from gsb_estado_previo where orden = 99),
                          'fotos_regularizadas', h.a_regularizar)
from gsb_huella_inicial h;

-- 4. Verificaciones (antes del COMMIT) -------------------------------------------------
create temp table gsb_estado_final on commit preserve rows as
${consulta};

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

${comprobacionesComunes('gsb_verificacion')}

${abortarSi('gsb_verificacion', 19, 'Verificaciones fallidas')}

insert into gsb_verificacion values (200, 'INTERVENCIÓN COMPLETADA', true, null);

commit;

-- Resultado (ya calculado antes del COMMIT). Todas las filas deben decir «OK».
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
`;

  // ------------------------------------------------------------------ 09 · reversión
  const sql09 = `-- =============================================================================
-- GSB-078 (v3, GSB-089) · REVERSIÓN DE EMERGENCIA DE 07 · proyecto gfijpxokvfbekuqxyjgm
${fecha}
--
-- SOLO con autorización expresa y SOLO si 08 dice «APLICADA» y se ha decidido deshacer la
-- migración (p. ej. un fallo grave en producción). No hace falta para «recuperar» una respuesta
-- perdida: para eso basta con ejecutar 08.
--
-- Deshace el CÓDIGO de la migración 20261205100000:
--   · borra las dos políticas de fotos-publicas, el disparador incidencias_cerrar_fotos y las
--     funciones gsb.cerrar_fotos_incidencia, gsb.foto_publica_retirable y api.retirar_publicacion;
--   · restaura gsb.validar_cambio_incidencia tal como estaba en 20261203100100_incidencias.sql.
-- NO toca datos: las fotos regularizadas siguen rechazadas (eran de incidencias rechazadas y
-- devolverlas a «pendiente» reabriría P-34) y NO borra ni modifica ninguna fila de la auditoría ni
-- del historial (son de solo inserción). Añade una marca «revertir_sql_07».
-- Mismo criterio de lectura del resultado que 07 (ABORTADO = nada aplicado; incierto → 08).
-- =============================================================================
begin;

drop table if exists pg_temp.gsb_estado_final, pg_temp.gsb_verificacion;

${identidad}

${bloqueo}

create temp table gsb_estado_previo on commit drop as
${consulta};

do $$
declare
  v_estado text := (select resultado from gsb_estado_previo where orden = 99);
begin
  if v_estado <> 'APLICADA' then
    raise exception 'ABORTADO (ROLLBACK completo): solo se revierte desde el estado APLICADA y el actual es %', v_estado;
  end if;
end
$$;

create temp table gsb_huella_inicial on commit drop as
select
  (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) as incidencias,
  (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) as fotos,
  (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as miembros,
  (select coalesce(max(id), 0) from gsb.auditoria) as auditoria_max,
  (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria;

drop policy gsb_publicas_retirables_borrado on storage.objects;
drop policy gsb_publicas_retirables_lectura on storage.objects;
drop trigger incidencias_cerrar_fotos on gsb.incidencias;
drop function api.retirar_publicacion(uuid, text);
drop function gsb.foto_publica_retirable(text);
drop function gsb.cerrar_fotos_incidencia();

-- >>> INICIO DE LA FUNCIÓN ORIGINAL (20261203100100_incidencias.sql)
${validarOriginal}
-- <<< FIN DE LA FUNCIÓN ORIGINAL

insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
values (null, null, 'revertir_sql_07', 'migracion', '20261205100000',
        jsonb_build_object('sql', '09-reversion-07'));

create temp table gsb_estado_final on commit preserve rows as
${consulta};

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado posterior NO APLICADA (revertida) (consulta 08)',
       (select resultado from gsb_estado_final where orden = 99) = 'NO APLICADA (revertida)',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 2, 'Incidencias, fotos y equipo sin ningún cambio',
       (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i)
         = (select incidencias from gsb_huella_inicial)
       and (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f)
         = (select fotos from gsb_huella_inicial)
       and (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m)
         = (select miembros from gsb_huella_inicial), null
union all
select 3, 'Auditoría anterior intacta; añadida solo la marca de reversión',
       (select md5(coalesce(string_agg(a::text, '|' order by a.id), ''))
          from gsb.auditoria a where a.id <= (select auditoria_max from gsb_huella_inicial))
       = (select auditoria from gsb_huella_inicial)
       and (select count(*) = 1 and bool_and(accion = 'revertir_sql_07')
            from gsb.auditoria where id > (select auditoria_max from gsb_huella_inicial)), null;

insert into gsb_verificacion
select 100 + orden, 'Estado posterior · ' || comprobacion,
       resultado not like 'FALLO%' and resultado <> 'INESPERADO',
       resultado
from gsb_estado_final where orden <> 99;

${abortarSi('gsb_verificacion', 16, 'Verificaciones fallidas')}

insert into gsb_verificacion values (200, 'REVERSIÓN COMPLETADA', true, null);

commit;

select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
`;

  return { [SALIDAS.aplicar]: sql07, [SALIDAS.estado]: sql08, [SALIDAS.revertir]: sql09 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const comprobar = process.argv.includes('--comprobar');
  let desfasados = 0;
  for (const [ruta, contenido] of Object.entries(generar())) {
    const destino = join(raiz, ruta);
    let actual = '';
    try {
      actual = readFileSync(destino, 'utf8');
    } catch {
      /* no existe */
    }
    if (actual === contenido) continue;
    if (comprobar) {
      console.error(`Desfasado: ${ruta} (ejecuta node scripts/sql-manual/generar-07.mjs)`);
      desfasados++;
    } else {
      writeFileSync(destino, contenido);
      console.log(`Escrito: ${ruta}`);
    }
  }
  if (desfasados) process.exit(1);
}
