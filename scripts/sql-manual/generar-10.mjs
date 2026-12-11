#!/usr/bin/env node
/**
 * GSB-131 · Genera los SQL manuales de la migración 20261207100000 (conservación y copias):
 *
 *   supabase/manual/10-conservacion-y-copias.sql   aplicación ÚNICA (todo o nada, verificada antes del COMMIT)
 *   supabase/manual/11-estado-migracion-10.sql     consulta independiente de SOLO LECTURA
 *   supabase/manual/12-reversion-10.sql            reversión de emergencia (sin tocar datos ni auditoría)
 *
 * Mismas garantías transaccionales que 07/08/09 (GSB-078, GSB-089): compatibilidad estructural, MD5 de los cuerpos con
 * CRLF → LF como ÚNICA normalización, permisos efectivos de todos los roles, comprobaciones
 * críticas antes del COMMIT y ROLLBACK automático. Además (GSB-131): plazos sin aprobar, pg_cron
 * sin cambios, privilegios y pertenencias de gsb_copias, y marca única con la huella de la migración.
 *
 * Uso: node scripts/sql-manual/generar-10.mjs [--comprobar]
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const leer = (r) => readFileSync(join(raiz, r), 'utf8');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');
const lf = (s) => s.replace(/\r\n/g, '\n');

export const VERSION = '20261207100000';
export const MIGRACION = `supabase/migrations/${VERSION}_conservacion_y_copias.sql`;
/** Migración posterior de cifrado en origen (GSB-139/148): SQL 13/14/15 (generar-13.mjs). */
export const MIGRACION_CIFRADO = 'supabase/migrations/20261208100000_copias_cifrado_en_origen.sql';
export const ESTADO_CIFRADO = 'APLICADA + CIFRADO EN ORIGEN (20261208100000)';
/** Funciones de la ejecución de copias que gsb_copias puede ejecutar tras el cifrado en origen. */
export const FUNCIONES_COPIAS_CIFRADO =
  'gsb.copias_clave_id, gsb.exportar_copia_cifrada, gsb.exportar_copia_fotos_esperadas';
export const SALIDAS = {
  aplicar: 'supabase/manual/10-conservacion-y-copias.sql',
  estado: 'supabase/manual/11-estado-migracion-10.sql',
  revertir: 'supabase/manual/12-reversion-10.sql',
};

function cuerpo(sql, cabecera) {
  const i = sql.indexOf(cabecera);
  if (i < 0) throw new Error(`No se encuentra «${cabecera}»`);
  const a = sql.indexOf('$$', i) + 2;
  return lf(sql.slice(a, sql.indexOf('$$', a)));
}

function sentencia(sql, cabecera) {
  const i = sql.indexOf(cabecera);
  const a = sql.indexOf('$$', i) + 2;
  return sql.slice(i, sql.indexOf('$$;', a) + 3);
}

/** Última definición ANTERIOR a la migración (la que hay hoy en producción). */
function previa(cabecera) {
  const archivos = readdirSync(join(raiz, 'supabase/migrations'))
    .filter((f) => f.endsWith('.sql') && f < `${VERSION}_`)
    .sort();
  let encontrada = null;
  for (const f of archivos) {
    const sql = leer(`supabase/migrations/${f}`);
    if (sql.includes(cabecera)) encontrada = { archivo: f, sql };
  }
  if (!encontrada) throw new Error(`Sin definición previa de «${cabecera}»`);
  return encontrada;
}

export function construir() {
  const mig = leer(MIGRACION);
  const huellaMigracion = md5(lf(mig));
  const cab = {
    impedir: 'create or replace function gsb.impedir_modificacion()',
    purgar: 'create or replace function gsb.purgar_datos_caducados()',
    caducadas: 'create or replace function gsb.fotos_rechazadas_caducadas()',
    listar: 'create or replace function api.servidor_fotos_para_borrar(',
    confirmar: 'create or replace function api.servidor_confirmar_borrado_foto(',
    sinPolitica: 'create or replace function gsb.copias_tablas_sin_politica()',
    activar: 'create or replace function gsb.activar_credencial_copias()',
  };
  const prevImpedir = previa(cab.impedir);
  const prevPurgar = previa(cab.purgar);
  const h = Object.fromEntries(Object.entries(cab).map(([k, c]) => [k, md5(cuerpo(mig, c))]));
  const hPrev = {
    impedir: md5(cuerpo(prevImpedir.sql, cab.impedir)),
    purgar: md5(cuerpo(prevPurgar.sql, cab.purgar)),
  };
  // Cuerpo de activar_credencial_copias tras la migración de cifrado en origen (GSB-148).
  const hActivarCifrado = md5(cuerpo(leer(MIGRACION_CIFRADO), cab.activar));

  // Esta huella solo acredita COMPATIBILIDAD. Una copia exacta comparte estos metadatos:
  // la identidad externa gfijpxokvfbekuqxyjgm se verifica en el panel o en la conexión.
  // No depende de incidencias, usuarios ni datos que legítimamente puedan borrarse.
  // Las cuatro funciones de SQL 07 no cambian con SQL 10, 13 ni 17.
  const base07 = leer('supabase/migrations/20261205100000_retirada_y_fotos_pendientes.sql');
  const funcionesBase = [
    [
      'gsb.cerrar_fotos_incidencia()',
      'create or replace function gsb.cerrar_fotos_incidencia()',
      '{}',
    ],
    [
      'gsb.validar_cambio_incidencia()',
      'create or replace function gsb.validar_cambio_incidencia()',
      '{}',
    ],
    [
      'gsb.foto_publica_retirable(text)',
      'create or replace function gsb.foto_publica_retirable(',
      '{authenticated}',
    ],
    [
      'api.retirar_publicacion(uuid,text)',
      'create or replace function api.retirar_publicacion(',
      '{authenticated}',
    ],
  ];
  const tablasBase = [
    'categorias',
    'contadores_codigo',
    'incidencias',
    'incidencia_categorias',
    'contactos',
    'fotos',
    'actuaciones',
    'comprobaciones',
    'historial_estados',
    'intentos_seguimiento',
    'envios_recientes',
    'configuracion',
    'miembros_equipo',
    'auditoria',
  ];
  // Forma de columnas extraída de las migraciones originales: nombre, tipo, modificador,
  // nulabilidad e identidad. No basta con conservar nombres de tablas en una base incompleta.
  const baseTablas = [
    '20261203100000_fundamentos.sql',
    '20261203100100_incidencias.sql',
    '20261203110000_lanzamiento.sql',
  ]
    .map((f) => leer(`supabase/migrations/${f}`))
    .join('\n');
  const columnasBase = tablasBase.map((tabla) => {
    const inicio = baseTablas.indexOf(`create table gsb.${tabla} (`);
    if (inicio < 0) throw new Error(`Sin definición original de gsb.${tabla}`);
    const ddl = baseTablas.slice(inicio, baseTablas.indexOf('\n);', inicio));
    const columnas = [
      ...ddl.matchAll(
        /^  (\w+) (gsb\.\w+(?:\[\])?|numeric\(9, 6\)|text|jsonb|boolean|timestamptz|uuid|bigint|smallint|integer|bytea|date)(?=\s|,|$)(.*)$/gm,
      ),
    ].map(([, nombre, tipo, resto]) => {
      const builtin = {
        boolean: 'bool',
        timestamptz: 'timestamptz',
        bigint: 'int8',
        smallint: 'int2',
        integer: 'int4',
      };
      let tipoPg = tipo.startsWith('numeric') ? 'numeric' : (builtin[tipo] ?? tipo);
      if (tipoPg.endsWith('[]')) tipoPg = tipoPg.replace('gsb.', 'gsb._').slice(0, -2);
      if (!tipoPg.startsWith('gsb.')) tipoPg = `pg_catalog.${tipoPg}`;
      return `${nombre}|${tipoPg}|${tipo.startsWith('numeric') ? 589834 : -1}|${/not null|primary key|generated always/.test(resto)}|${resto.includes('generated always') ? 'a' : ''}`;
    });
    if (!columnas.length) throw new Error(`Sin columnas originales de gsb.${tabla}`);
    return [tabla, columnas.sort((a, b) => (a.split('|')[0] < b.split('|')[0] ? -1 : 1)).join(';')];
  });
  const compatibilidad = `select current_database() = 'postgres'
    and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
    and (select count(*) = 4 from pg_roles where rolname in ('postgres', 'anon', 'authenticated', 'service_role'))
    and not exists (
      select 1 from unnest(array[${tablasBase.map((t) => `'gsb.${t}'`).join(', ')}]) t(nombre)
      left join pg_class c on c.oid = to_regclass(t.nombre)
      where c.oid is null or c.relkind <> 'r' or not c.relrowsecurity
        or c.relowner <> (select oid from pg_roles where rolname = 'postgres'))
    and not exists (
      select 1 from (values ${columnasBase
        .map(([tabla, columnas]) => `('gsb.${tabla}', '${columnas}')`)
        .join(',\n                           ')}) esperado(tabla, columnas)
      where esperado.columnas is distinct from (
        select string_agg(a.attname || '|' || n.nspname || '.' || t.typname || '|' ||
          a.atttypmod || '|' || a.attnotnull || '|' || a.attidentity::text, ';' order by a.attname collate "C")
        from pg_attribute a join pg_type t on t.oid = a.atttypid
          join pg_namespace n on n.oid = t.typnamespace
        where a.attrelid = to_regclass(esperado.tabla) and a.attnum > 0 and not a.attisdropped))
    and not exists (
      select 1 from (values ${funcionesBase
        .map(
          ([firma, cabecera, roles]) =>
            `('${firma}', '${md5(cuerpo(base07, cabecera))}', '${roles}'::text[])`,
        )
        .join(',\n                           ')}) f(firma, huella, concedidas)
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
            and pg_has_role(r.oid, permitido.oid, 'usage'))))`;
  const avisoIdentidad = `-- REQUISITO INDEPENDIENTE: confirmar en el panel o en la conexión el proyecto exclusivo
-- gfijpxokvfbekuqxyjgm ANTES de ejecutar. SQL solo comprueba COMPATIBILIDAD de metadatos;
-- ni el nombre postgres ni una copia idéntica de estos objetos acreditan la identidad externa.
-- La compatibilidad no depende de incidencias de prueba (eliminadas en GSB-196).
-- De las tablas se comparan columnas, tipos, nulabilidad, identidad, propietario y RLS;
-- esta huella no comprueba todas sus restricciones, índices ni políticas.`;

  const consulta = `with
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  ${compatibilidad} as ok
),
copias as (select oid from pg_roles where rolname = 'gsb_copias'),
-- Huella del cuerpo: MD5 de prosrc con CRLF convertido en LF (GSB-089). Nada más se normaliza.
-- md5_cifrado: cuerpo tras la migración 20261208100000 (cifrado en origen, GSB-148).
funciones (orden, firma, md5_aplicada, md5_previa, md5_cifrado, secdef, concedidas) as (
  values (1, 'gsb.impedir_modificacion()', '${h.impedir}', '${hPrev.impedir}', null, false, '{}'::text[]),
         (2, 'gsb.purgar_datos_caducados()', '${h.purgar}', '${hPrev.purgar}', null, true, '{service_role}'::text[]),
         (3, 'gsb.fotos_rechazadas_caducadas()', '${h.caducadas}', null, null, true, '{}'::text[]),
         (4, 'api.servidor_fotos_para_borrar(integer)', '${h.listar}', null, null, true, '{service_role}'::text[]),
         (5, 'api.servidor_confirmar_borrado_foto(uuid)', '${h.confirmar}', null, null, true, '{service_role}'::text[]),
         (6, 'gsb.copias_tablas_sin_politica()', '${h.sinPolitica}', null, null, true, '{gsb_copias}'::text[]),
         (7, 'gsb.activar_credencial_copias()', '${h.activar}', null, '${hActivarCifrado}', false, '{}'::text[])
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
  from gsb.configuracion where clave like 'conservacion\\_%'
),
marcas as (
  select coalesce(max(id) filter (where accion = 'aplicar_sql_10'), 0) as aplicar,
         coalesce(max(id) filter (where accion = 'revertir_sql_10'), 0) as revertir,
         count(*) filter (where accion = 'aplicar_sql_10') as n_aplicar,
         count(*) filter (where accion = 'revertir_sql_10') as n_revertir,
         (array_agg(detalles ->> 'huella_migracion' order by id desc) filter (where accion = 'aplicar_sql_10'))[1] as huella_marca,
         coalesce(bool_and(coalesce(entidad = 'migracion' and entidad_id = '${VERSION}'
           and (accion <> 'aplicar_sql_10' or detalles ->> 'huella_migracion' = '${huellaMigracion}'), false)), true) as marcas_ok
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
                     and funciones_ajenas is not distinct from '${FUNCIONES_COPIAS_CIFRADO}'
              from rol), false) as rol_ok_cifrado,
    (select concat_ws('; ',
       case when not atributos_ok then 'atributos' end, case when not sin_pertenencias then 'pertenece a otro rol' end,
       case when not miembros_ok then 'miembros inesperados' end, case when not esquema_ok then 'esquema gsb' end,
       case when lee_alguna_gsb then 'lee tablas de gsb en claro' end, 'escritura: ' || escritura,
       'lectura ajena: ' || lectura_ajena, case when por_defecto_alguno then 'privilegios por defecto' end,
       case when funciones_ajenas is distinct from '${FUNCIONES_COPIAS_CIFRADO}' then 'funciones: ' || coalesce(funciones_ajenas, 'ninguna') end)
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
           and disparadores_ok and aplicar > revertir and n_aplicar = n_revertir + 1 then '${ESTADO_CIFRADO}'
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
      case when huella_marca is null then 'sin marca' when huella_marca = '${huellaMigracion}' then 'OK ${huellaMigracion}' else 'FALLO: ' || huella_marca end),
  (18, 'Migración posterior 20261208100000 (cifrado en origen) presente (informativo; detalle en SQL 14)',
      case when cifrado then 'sí' else 'no' end),
  (99, 'ESTADO', estado)
) as v (orden, comprobacion, resultado)
order by v.orden`;

  const identidad = `${avisoIdentidad}
do $$
begin
  if not (${compatibilidad}) then
    raise exception 'ABORTADO: metadatos incompatibles con Guadarrama sin barreras; confirmar externamente el proyecto gfijpxokvfbekuqxyjgm';
  end if;
end
$$;`;

  const bloqueo = `-- Nadie puede escribir en estas tablas mientras dura la transacción (unos segundos). Si no se
-- obtiene el bloqueo en 15 s, se aborta sin aplicar nada.
set local lock_timeout = '15s';
lock table gsb.incidencias, gsb.fotos, gsb.contactos, gsb.historial_estados, gsb.miembros_equipo,
  gsb.configuracion, gsb.auditoria in share row exclusive mode;`;

  // Huellas de todo lo que la migración NO debe cambiar. Los datos solo se resumen (MD5), nunca
  // se muestran.
  const FUNCIONES_10 = `'impedir_modificacion', 'purgar_datos_caducados', 'fotos_rechazadas_caducadas',
                            'servidor_fotos_para_borrar', 'servidor_confirmar_borrado_foto',
                            'copias_tablas_sin_politica', 'activar_credencial_copias'`;
  const huellas = (excluirClaves, excluirFunciones = FUNCIONES_10) => `select
  (select md5(coalesce(string_agg(i::text, '|' order by i.id), '')) from gsb.incidencias i) as incidencias,
  (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from gsb.fotos f) as fotos,
  (select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from gsb.contactos x) as contactos,
  (select md5(coalesce(string_agg(x::text, '|' order by x.id), '')) from gsb.historial_estados x) as historial,
  (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as miembros,
  (select md5(coalesce(string_agg(f.id::text || f.status::text || f.factor_type::text, '|' order by f.id), ''))
     from auth.mfa_factors f) as factores,
  (select md5(coalesce(string_agg(x::text, '|' order by x.clave), '')) from gsb.configuracion x
    ${excluirClaves ? `where x.clave not in (${excluirClaves})` : ''}) as configuracion,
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
      and p.proname not in (${excluirFunciones})) as otras_funciones,
  (case when to_regclass('cron.job') is null then 'sin pg_cron'
        else md5(coalesce((xpath('/row/x/text()', query_to_xml(
          'select string_agg(jobid || '' '' || jobname || '' '' || schedule || '' '' || command || '' '' || active::text, ''|'' order by jobid) as x from cron.job',
          false, true, '')))[1]::text, '')) end) as cron`;

  const clavesNuevas = `'conservacion_incidencias_no_publicadas_dias', 'conservacion_auditoria_dias'`;

  const cambios = (prefijo) => `insert into gsb_verificacion
select ${prefijo} + 1, 'Incidencias, fotos, contactos e historial sin ningún cambio',
       a.incidencias = b.incidencias and a.fotos = b.fotos and a.contactos = b.contactos and a.historial = b.historial, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select ${prefijo} + 2, 'Equipo, factores MFA, roles ajenos y pertenencias sin cambios',
       a.miembros = b.miembros and a.factores = b.factores and a.roles = b.roles and a.pertenencias = b.pertenencias, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select ${prefijo} + 3, 'Resto de funciones de gsb/api, políticas ajenas y configuración previa sin cambios',
       a.otras_funciones = b.otras_funciones and a.politicas = b.politicas and a.configuracion = b.configuracion, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select ${prefijo} + 4, 'pg_cron: tareas programadas sin ningún cambio', a.cron = b.cron, b.cron
from gsb_huella_inicial a, gsb_huella_final b;`;

  const abortarSi = (total, motivo) => `do $$
declare
  v_fallos text;
  v_total integer;
begin
  select count(*), string_agg(orden || '. ' || comprobacion || coalesce(' [' || detalle || ']', ''), '; ' order by orden)
         filter (where ok is not true)
  into v_total, v_fallos from gsb_verificacion;
  if v_total <> ${total} then
    raise exception 'ABORTADO (ROLLBACK completo): se esperaban ${total} verificaciones y hay %', v_total;
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). ${motivo}: %', v_fallos;
  end if;
end
$$;`;

  const comunes = `insert into gsb_verificacion
select 100 + orden, 'Estado posterior · ' || comprobacion,
       resultado not like 'FALLO%' and resultado <> 'INESPERADO',
       resultado
from gsb_estado_final where orden <> 99;`;
  const N_ESTADO = 18; // filas de la consulta 11 sin contar la 99

  const fecha = `${avisoIdentidad}
-- (Archivo GENERADO por scripts/sql-manual/generar-10.mjs: no editar a mano.)`;

  // ------------------------------------------------------------------ 11 · solo lectura
  const sql11 = `-- =============================================================================
-- GSB-131 · ESTADO DE LA MIGRACIÓN ${VERSION} · SOLO LECTURA · proyecto gfijpxokvfbekuqxyjgm
${fecha}
--
-- Una única sentencia SELECT: no escribe ni bloquea. Se puede ejecutar cuantas veces se quiera,
-- antes y después de 10 o de 12. SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
--
-- La última fila (99 · ESTADO) dice:
--   NO APLICADA              base compatible, migración ausente y sin restos; exige autorización e identidad externa.
--   NO APLICADA (revertida)  igual, tras una reversión con 12.
--   APLICADA                 todo presente y correcto, con su marca única: NO repetir 10.
--   ${ESTADO_CIFRADO}
--                            10 aplicada y DESPUÉS la migración de cifrado en origen (SQL 13):
--                            NO ejecutar 10 ni 12. Su detalle se consulta con 14.
--   INESPERADO               restos parciales, permisos o rol distintos de lo esperado: NO
--                            ejecutar nada; copiar la tabla.
--   BASE INCORRECTA          metadatos incompatibles: NO ejecutar nada. No es una prueba de identidad externa.
-- Las filas 11 a 15 y 18 son informativas: plazos, pg_cron, pg_net/Vault, P-37 y cifrado en origen. La fila 12 debe decir
-- NINGUNO mientras VXG no apruebe los plazos.
-- =============================================================================
${consulta};
`;

  // ------------------------------------------------------------------ 10 · aplicación
  const sql10 = `-- =============================================================================
-- GSB-124/131 · CONSERVACIÓN (P-44, P-45) Y CREDENCIAL DE COPIAS (P-41) · proyecto gfijpxokvfbekuqxyjgm
${fecha}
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
--   2. Aplica la migración ${VERSION} copiada LITERALMENTE.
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
${identidad}

${bloqueo}

-- 1. Estado previo y requisitos ----------------------------------------------------------
create temp table gsb_estado_previo on commit drop as
${consulta};

do $$
declare
  v_estado text := (select resultado from gsb_estado_previo where orden = 99);
begin
  if v_estado = 'APLICADA' then
    raise exception 'ABORTADO (ROLLBACK completo): la migración ya está APLICADA; no se repite (aplicación única)';
  end if;
  if v_estado = '${ESTADO_CIFRADO}' then
    raise exception 'ABORTADO (ROLLBACK completo): la migración ya está APLICADA y también la de cifrado en origen; no se repite (aplicación única)';
  end if;
  if v_estado not in ('NO APLICADA', 'NO APLICADA (revertida)') then
    raise exception 'ABORTADO (ROLLBACK completo): el estado previo es % (ejecutar 11 y copiar la tabla)', v_estado;
  end if;
  if exists (select 1 from gsb.configuracion where clave like 'conservacion\\_%' and aprobado_por_vxg) then
    raise exception 'ABORTADO (ROLLBACK completo): hay plazos de conservación aprobados (%); requiere análisis antes de aplicar',
      (select string_agg(clave, ', ') from gsb.configuracion where clave like 'conservacion\\_%' and aprobado_por_vxg);
  end if;
  if to_regclass('cron.job') is not null and coalesce((xpath('/row/n/text()', query_to_xml(
       'select count(*) as n from cron.job where jobname = ''gsb-purga-archivos''', false, true, '')))[1]::text, '0') <> '0' then
    raise exception 'ABORTADO (ROLLBACK completo): ya existe la tarea gsb-purga-archivos en pg_cron';
  end if;
end
$$;

create temp table gsb_huella_inicial on commit drop as
${huellas(clavesNuevas)};

-- 2. MIGRACIÓN ${VERSION} (copia literal) ------------------------------------------
-- >>> INICIO DE LA MIGRACIÓN
${mig}-- <<< FIN DE LA MIGRACIÓN

-- 3. Marca de ejecución (aplicación única) ------------------------------------------------
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
values (null, null, 'aplicar_sql_10', 'migracion', '${VERSION}',
        jsonb_build_object('sql', '10-conservacion-y-copias',
                           'huella_migracion', '${huellaMigracion}',
                           'estado_previo', (select resultado from gsb_estado_previo where orden = 99)));

-- 4. Verificaciones (antes del COMMIT) -------------------------------------------------
create temp table gsb_estado_final on commit preserve rows as
${consulta};

create temp table gsb_huella_final on commit drop as
${huellas(clavesNuevas)};

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado previo: ' || (select resultado from gsb_estado_previo where orden = 99), true, null
union all
select 2, 'Estado posterior APLICADA (consulta 11)',
       (select resultado from gsb_estado_final where orden = 99) = 'APLICADA',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 3, 'Plazos nuevos creados SIN aprobar y ningún plazo aprobado (no se activa ninguna purga)',
       (select count(*) = 2 and bool_and(not aprobado_por_vxg) from gsb.configuracion where clave in (${clavesNuevas}))
       and not exists (select 1 from gsb.configuracion where clave like 'conservacion\\_%' and aprobado_por_vxg), null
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

${cambios(10)}

${comunes}

${abortarSi(5 + 4 + N_ESTADO, 'Verificaciones fallidas')}

insert into gsb_verificacion values (200, 'INTERVENCIÓN COMPLETADA', true, null);

commit;

-- Resultado (ya calculado antes del COMMIT). Todas las filas deben decir «OK».
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
`;

  // ------------------------------------------------------------------ 12 · reversión
  const sql12 = `-- =============================================================================
-- GSB-131 · REVERSIÓN DE EMERGENCIA DE 10 · proyecto gfijpxokvfbekuqxyjgm
${fecha}
--
-- SOLO con autorización expresa y SOLO si 11 dice «APLICADA» y se decide deshacer la migración.
-- No hace falta para «recuperar» una respuesta perdida: para eso basta con ejecutar 11.
--
-- Deshace el CÓDIGO de la migración ${VERSION}:
--   · quita las políticas copias_lectura, los privilegios de gsb_copias y el propio rol;
--   · borra las 5 funciones nuevas;
--   · restaura gsb.impedir_modificacion (${prevImpedir.archivo}) y gsb.purgar_datos_caducados
--     (${prevPurgar.archivo}) tal como están hoy en producción;
--   · borra las 2 claves de plazo nuevas (solo si siguen SIN aprobar).
-- NO toca incidencias, fotos, contactos, historial ni equipo, y NO borra ni modifica ninguna fila
-- de la auditoría. Añade la marca «revertir_sql_10». Aborta si gsb_copias tiene una sesión abierta
-- (una copia en curso) o si alguno de los plazos nuevos está aprobado.
-- Mismo criterio de lectura del resultado que 10 (ABORTADO = nada aplicado; incierto → 11).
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
  if v_estado = '${ESTADO_CIFRADO}' then
    raise exception 'ABORTADO (ROLLBACK completo): está aplicada la migración de cifrado en origen; revertirla antes con 15-reversion-13.sql';
  end if;
  if v_estado <> 'APLICADA' then
    raise exception 'ABORTADO (ROLLBACK completo): solo se revierte desde el estado APLICADA y el actual es %', v_estado;
  end if;
  if exists (select 1 from gsb.configuracion where clave in (${clavesNuevas}) and aprobado_por_vxg) then
    raise exception 'ABORTADO (ROLLBACK completo): un plazo nuevo está aprobado; revertir cambiaría la conservación acordada';
  end if;
  if exists (select 1 from pg_stat_activity where usename = 'gsb_copias') then
    raise exception 'ABORTADO (ROLLBACK completo): gsb_copias tiene una sesión abierta (copia en curso); reintentar más tarde';
  end if;
end
$$;

create temp table gsb_huella_inicial on commit drop as
${huellas(clavesNuevas)};

do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'gsb' loop
    execute format('drop policy if exists copias_lectura on gsb.%I', t.tablename);
  end loop;
end
$$;
alter default privileges in schema gsb revoke select on tables from gsb_copias;
alter default privileges in schema gsb revoke select on sequences from gsb_copias;
revoke all on all tables in schema gsb from gsb_copias;
revoke all on all sequences in schema gsb from gsb_copias;
revoke all on schema gsb from gsb_copias;
drop function gsb.copias_tablas_sin_politica();
drop function gsb.activar_credencial_copias();
drop function api.servidor_confirmar_borrado_foto(uuid);
drop function api.servidor_fotos_para_borrar(integer);
drop function gsb.fotos_rechazadas_caducadas();
drop role gsb_copias;

-- >>> INICIO DE LAS FUNCIONES PREVIAS (${prevImpedir.archivo}, ${prevPurgar.archivo})
${sentencia(prevImpedir.sql, cab.impedir)}

${sentencia(prevPurgar.sql, cab.purgar)}
-- <<< FIN DE LAS FUNCIONES PREVIAS

delete from gsb.configuracion where clave in (${clavesNuevas}) and not aprobado_por_vxg;

insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
values (null, null, 'revertir_sql_10', 'migracion', '${VERSION}', jsonb_build_object('sql', '12-reversion-10'));

create temp table gsb_estado_final on commit preserve rows as
${consulta};

create temp table gsb_huella_final on commit drop as
${huellas(clavesNuevas)};

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado posterior NO APLICADA (revertida) (consulta 11)',
       (select resultado from gsb_estado_final where orden = 99) = 'NO APLICADA (revertida)',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 2, 'Auditoría anterior intacta; añadida solo la marca de reversión',
       (select md5(coalesce(string_agg(a::text, '|' order by a.id), ''))
          from gsb.auditoria a where a.id <= (select auditoria_max from gsb_huella_inicial))
       = (select auditoria from gsb_huella_inicial)
       and (select count(*) = 1 and bool_and(accion = 'revertir_sql_10')
            from gsb.auditoria where id > (select auditoria_max from gsb_huella_inicial)), null;

${cambios(10)}

${comunes}

${abortarSi(2 + 4 + N_ESTADO, 'Verificaciones fallidas')}

insert into gsb_verificacion values (200, 'REVERSIÓN COMPLETADA', true, null);

commit;

select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
`;

  return {
    salidas: { [SALIDAS.aplicar]: sql10, [SALIDAS.estado]: sql11, [SALIDAS.revertir]: sql12 },
    // Piezas reutilizadas por generar-13.mjs (mismas garantías, GSB-148).
    piezas: {
      consulta,
      compatibilidad,
      avisoIdentidad,
      identidad,
      bloqueo,
      huellas,
      abortarSi,
      cab,
      mig,
      cuerpo,
      sentencia,
      md5,
      lf,
    },
  };
}

export const generar = () => construir().salidas;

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
      console.error(`Desfasado: ${ruta} (ejecuta node scripts/sql-manual/generar-10.mjs)`);
      desfasados++;
    } else {
      writeFileSync(destino, contenido);
      console.log(`Escrito: ${ruta}`);
    }
  }
  if (desfasados) process.exit(1);
}
