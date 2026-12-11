#!/usr/bin/env node
/**
 * GSB-148 · Genera los SQL manuales de la migración 20261208100000 (copias cifradas en origen):
 *
 *   supabase/manual/13-cifrado-en-origen.sql     aplicación ÚNICA (todo o nada, verificada antes del COMMIT)
 *   supabase/manual/14-estado-migracion-13.sql   consulta independiente de SOLO LECTURA
 *   supabase/manual/15-reversion-13.sql          reversión de emergencia al estado de SQL 10
 *
 * Mismas garantías que SQL 10 (GSB-131), con sus mismas piezas (generar-10.mjs): comprobación de
 * compatibilidad estructural, bloqueo, MD5 de los cuerpos con CRLF → LF como ÚNICA normalización, permisos efectivos
 * de todos los roles, comprobaciones críticas antes del COMMIT, ROLLBACK automático, marca única
 * con la huella de la migración y huellas de todo lo que no debe cambiar (datos, equipo, MFA,
 * roles, políticas, otras funciones, configuración y pg_cron). Además, la consulta de estado de
 * SQL 10 (11) va DENTRO de 14 como requisito: 13 solo se aplica sobre 10 APLICADA y deja 11 en
 * «APLICADA + CIFRADO EN ORIGEN».
 *
 * Uso: node scripts/sql-manual/generar-13.mjs [--comprobar]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ESTADO_CIFRADO,
  FUNCIONES_COPIAS_CIFRADO,
  MIGRACION as MIGRACION_10,
  MIGRACION_CIFRADO,
  construir,
} from './generar-10.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const leer = (r) => readFileSync(join(raiz, r), 'utf8');

export const VERSION = '20261208100000';
export const MIGRACION = MIGRACION_CIFRADO;
export const SALIDAS = {
  aplicar: 'supabase/manual/13-cifrado-en-origen.sql',
  estado: 'supabase/manual/14-estado-migracion-13.sql',
  revertir: 'supabase/manual/15-reversion-13.sql',
};

export function generar() {
  const { piezas } = construir();
  const {
    identidad,
    compatibilidad,
    avisoIdentidad,
    bloqueo,
    huellas,
    abortarSi,
    cuerpo,
    sentencia,
    md5,
    lf,
  } = piezas;
  const consulta10 = piezas.consulta;
  const mig = leer(MIGRACION);
  const mig10 = leer(MIGRACION_10);
  const huellaMigracion = md5(lf(mig));
  const cab = {
    establecer: 'create or replace function gsb.establecer_clave_copias(',
    claveId: 'create or replace function gsb.copias_clave_id()',
    exportar: 'create or replace function gsb.exportar_copia_cifrada(',
    esperadas: 'create or replace function gsb.exportar_copia_fotos_esperadas()',
    foto: 'create or replace function api.servidor_foto_para_copia(',
    cifrar: 'create or replace function api.servidor_cifrar_para_copia(',
    activar: 'create or replace function gsb.activar_credencial_copias()',
    sinPolitica: 'create or replace function gsb.copias_tablas_sin_politica()',
  };
  const h = Object.fromEntries(
    Object.entries(cab)
      .filter(([k]) => k !== 'sinPolitica')
      .map(([k, c]) => [k, md5(cuerpo(mig, c))]),
  );
  const h10 = {
    activar: md5(cuerpo(mig10, cab.activar)),
    sinPolitica: md5(cuerpo(mig10, cab.sinPolitica)),
  };

  // Privilegios de lectura de gsb_copias en SQL 10 (copia LITERAL de la migración 20261207100000).
  const ini = mig10.indexOf('grant select on all tables in schema gsb to gsb_copias;');
  const fin = mig10.indexOf(cab.sinPolitica);
  if (ini < 0 || fin < ini) throw new Error('No se encuentran los privilegios de gsb_copias en 10');
  const lectura10 = mig10.slice(ini, fin).trimEnd();

  const consulta = `with
-- Estado de SQL 10 (consulta 11 completa, sin cambios): requisito de esta migración.
estado10 as (select s.resultado from (
${consulta10}
) s where s.orden = 99),
dueno as (select c.relowner as oid from pg_class c where c.oid = 'gsb.incidencias'::regclass),
huella as (
  ${compatibilidad} as ok
),
copias as (select oid from pg_roles where rolname = 'gsb_copias'),
-- Huella del cuerpo: MD5 de prosrc con CRLF convertido en LF (GSB-089). Nada más se normaliza.
funciones (orden, firma, md5_aplicada, md5_previa, secdef, concedidas) as (
  values (1, 'gsb.establecer_clave_copias(text)', '${h.establecer}', null, false, '{}'::text[]),
         (2, 'gsb.copias_clave_id()', '${h.claveId}', null, true, '{gsb_copias}'::text[]),
         (3, 'gsb.exportar_copia_cifrada(integer)', '${h.exportar}', null, true, '{gsb_copias}'::text[]),
         (4, 'gsb.exportar_copia_fotos_esperadas()', '${h.esperadas}', null, true, '{gsb_copias}'::text[]),
         (5, 'api.servidor_foto_para_copia(text)', '${h.foto}', null, true, '{service_role}'::text[]),
         (6, 'api.servidor_cifrar_para_copia(bytea)', '${h.cifrar}', null, true, '{service_role}'::text[]),
         (7, 'gsb.activar_credencial_copias()', '${h.activar}', '${h10.activar}', false, '{}'::text[]),
         (8, 'gsb.copias_tablas_sin_politica()', null, '${h10.sinPolitica}', true, '{gsb_copias}'::text[])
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
         (array_agg(detalles ->> 'huella_migracion' order by id desc) filter (where accion = 'aplicar_sql_13'))[1] as huella_marca,
         coalesce(bool_and(coalesce(entidad = 'migracion' and entidad_id = '${VERSION}'
           and (accion <> 'aplicar_sql_13' or detalles ->> 'huella_migracion' = '${huellaMigracion}'), false)), true) as marcas_ok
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
                     and funciones is not distinct from '${FUNCIONES_COPIAS_CIFRADO}' from rol), false) as rol_ok,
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
      when not marcas_ok then 'INESPERADO'
      when estado10 in ('NO APLICADA', 'NO APLICADA (revertida)') and funciones_nuevas = 0 and not hay_tabla
           and not hay_vista then 'REQUIERE SQL 10'
      when estado10 = 'APLICADA' and funciones_nuevas = 0 and cuerpos_previos and not hay_tabla and not hay_vista
           and seguridad_ok and indebidos is null and aplicar <= revertir and n_aplicar = n_revertir
           then case when n_revertir > 0 then 'NO APLICADA (revertida)' else 'NO APLICADA' end
      when estado10 = '${ESTADO_CIFRADO}' and funciones_nuevas = 6 and cuerpos_aplicados and seguridad_ok
           and indebidos is null and hay_tabla and tabla_rls and acceso_tabla is null and hay_vista
           and vista_barrera and acceso_vista is null and hay_rol and rol_ok and aplicar > revertir and n_aplicar = n_revertir + 1 then 'APLICADA'
      else 'INESPERADO'
    end as estado
  from c
)
select v.orden, v.comprobacion, v.resultado
from e cross join lateral (values
  (1, 'Compatibilidad estructural (identidad gfijpxokvfbekuqxyjgm: verificar externamente)', case when huella_ok then 'OK' else 'FALLO' end),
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
  (9, 'Rol gsb_copias: sin lectura en claro; solo ${FUNCIONES_COPIAS_CIFRADO}',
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
      case when huella_marca is null then 'sin marca' when huella_marca = '${huellaMigracion}' then 'OK ${huellaMigracion}' else 'FALLO: ' || huella_marca end),
  (99, 'ESTADO', estado)
) as v (orden, comprobacion, resultado)
order by v.orden`;

  const FUNCIONES_13 = `'establecer_clave_copias', 'copias_clave_id', 'exportar_copia_cifrada',
                            'exportar_copia_fotos_esperadas', 'servidor_foto_para_copia', 'servidor_cifrar_para_copia',
                            'activar_credencial_copias', 'copias_tablas_sin_politica'`;
  const huellas13 = huellas(null, FUNCIONES_13);

  const cambios = `insert into gsb_verificacion
select 11, 'Incidencias, fotos, contactos e historial sin ningún cambio',
       a.incidencias = b.incidencias and a.fotos = b.fotos and a.contactos = b.contactos and a.historial = b.historial, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select 12, 'Equipo, factores MFA, roles ajenos y pertenencias sin cambios',
       a.miembros = b.miembros and a.factores = b.factores and a.roles = b.roles and a.pertenencias = b.pertenencias, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select 13, 'Resto de funciones de gsb/api, políticas ajenas y configuración sin cambios',
       a.otras_funciones = b.otras_funciones and a.politicas = b.politicas and a.configuracion = b.configuracion, null
from gsb_huella_inicial a, gsb_huella_final b
union all
select 14, 'pg_cron: tareas programadas sin ningún cambio', a.cron = b.cron, b.cron
from gsb_huella_inicial a, gsb_huella_final b;`;

  const comunes = `insert into gsb_verificacion
select 100 + orden, 'Estado posterior · ' || comprobacion,
       resultado not like 'FALLO%' and resultado not in ('INESPERADO', 'BASE INCORRECTA'),
       resultado
from gsb_estado_final where orden <> 99;`;
  const N_ESTADO = 14; // filas de la consulta 14 sin contar la 99

  const auditoria = (accion) => `(select md5(coalesce(string_agg(a::text, '|' order by a.id), ''))
          from gsb.auditoria a where a.id <= (select auditoria_max from gsb_huella_inicial))
       = (select auditoria from gsb_huella_inicial)
       and (select count(*) = 1 and bool_and(accion = '${accion}')
            from gsb.auditoria where id > (select auditoria_max from gsb_huella_inicial))`;

  const sesion = `if exists (select 1 from pg_stat_activity where usename = 'gsb_copias') then
    raise exception 'ABORTADO (ROLLBACK completo): gsb_copias tiene una sesión abierta (copia en curso); reintentar más tarde';
  end if;`;

  const fecha = `${avisoIdentidad}
-- (Archivo GENERADO por scripts/sql-manual/generar-13.mjs: no editar a mano.)`;

  // ------------------------------------------------------------------ 14 · solo lectura
  const sql14 = `-- =============================================================================
-- GSB-148 · ESTADO DE LA MIGRACIÓN ${VERSION} (CIFRADO EN ORIGEN) · SOLO LECTURA · proyecto gfijpxokvfbekuqxyjgm
${fecha}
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
--   BASE INCORRECTA          metadatos incompatibles: NO ejecutar nada. No es una prueba de identidad externa.
-- Las filas 10, 11 y 12 son informativas (inicio de sesión de gsb_copias, clave pública, pg_net/Vault).
-- =============================================================================
${consulta};
`;

  // ------------------------------------------------------------------ 13 · aplicación
  const sql13 = `-- =============================================================================
-- GSB-148 · COPIAS CIFRADAS EN ORIGEN (P-41, propuesta D, ADR-0022) · proyecto gfijpxokvfbekuqxyjgm
${fecha}
--
-- REQUIERE AUTORIZACIÓN EXPRESA. Antes, ejecutar 14-estado-migracion-13.sql: debe decir
-- «NO APLICADA» y su fila 2, «APLICADA» (SQL 10 aplicada).
--
-- CÓMO EJECUTARLO: Supabase → proyecto gfijpxokvfbekuqxyjgm → SQL Editor → New query → pegar ESTE
-- ARCHIVO COMPLETO → Run.
--
-- CÓMO LEER EL RESULTADO:
--   a) Tabla con todas las filas «OK» y la última «INTERVENCIÓN COMPLETADA» → aplicada.
--   b) ERROR que empieza por «ABORTADO» → ROLLBACK: no se ha aplicado nada. Copiar el mensaje.
--      NO reintentar.
--   c) Cualquier otro caso (otro error, tiempo agotado, corte, pantalla en blanco) → RESULTADO
--      INCIERTO. Ejecutar 14: dirá APLICADA o NO APLICADA. NO repetir 13 sin consultar 14.
--
-- APLICACIÓN ÚNICA: si la migración ya está APLICADA, aborta sin tocar nada. La marca
-- «aplicar_sql_13» de la auditoría guarda la huella MD5 de la migración aplicada.
--
-- QUÉ HACE (todo o nada):
--   0. Comprueba la compatibilidad estructural y bloquea la escritura en incidencias, fotos, contactos,
--      historial, equipo, configuración y auditoría (unos segundos; aborta si no lo logra en 15 s).
--   1. Exige estado previo NO APLICADA (con SQL 10 APLICADA), gsb_copias SIN inicio de sesión y sin
--      sesiones abiertas, y las funciones de pgcrypto necesarias. Si no, aborta.
--   2. Aplica la migración ${VERSION} copiada LITERALMENTE: gsb_copias deja de leer las tablas
--      (políticas y privilegios fuera) y solo podrá exportar texto cifrado con la clave pública.
--   3. Deja la marca «aplicar_sql_13».
--   4. Verifica ANTES del COMMIT: estado APLICADA (cuerpos MD5, permisos efectivos de todos los
--      roles, tabla y vista sin acceso de otros roles, gsb_copias sin lectura en claro y solo con
--      las 3 funciones de exportación), consulta 11 en «${ESTADO_CIFRADO}»,
--      gsb_copias SIN inicio de sesión, clave pública SIN establecer, y que no cambian datos,
--      equipo, MFA, roles, políticas ajenas, otras funciones, configuración, pg_cron ni la
--      auditoría anterior. Si algo falla: ROLLBACK completo.
-- NO establece la clave pública, NO activa gsb_copias, NO despliega funciones ni crea secretos y
-- NO programa nada en pg_cron. Eso se hace después, con autorización (docs/copias-de-seguridad.md).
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
  if v_estado = 'REQUIERE SQL 10' then
    raise exception 'ABORTADO (ROLLBACK completo): falta la migración 20261207100000; ejecutar antes 10-conservacion-y-copias.sql';
  end if;
  if v_estado not in ('NO APLICADA', 'NO APLICADA (revertida)') then
    raise exception 'ABORTADO (ROLLBACK completo): el estado previo es % (ejecutar 14 y copiar la tabla)', v_estado;
  end if;
  if (select rolcanlogin from pg_roles where rolname = 'gsb_copias') then
    raise exception 'ABORTADO (ROLLBACK completo): gsb_copias tiene inicio de sesión (sistema anterior de copias, lectura en claro); desactivarlo antes (docs/procedimiento-sql-13.md)';
  end if;
  ${sesion}
  if to_regprocedure('extensions.pgp_pub_encrypt_bytea(bytea,bytea,text)') is null
     or to_regprocedure('extensions.dearmor(text)') is null
     or to_regprocedure('extensions.pgp_key_id(bytea)') is null
     or to_regprocedure('extensions.digest(bytea,text)') is null then
    raise exception 'ABORTADO (ROLLBACK completo): faltan funciones de pgcrypto en el esquema extensions';
  end if;
end
$$;

create temp table gsb_huella_inicial on commit drop as
${huellas13};

-- 2. MIGRACIÓN ${VERSION} (copia literal) ------------------------------------------
-- >>> INICIO DE LA MIGRACIÓN
${mig}-- <<< FIN DE LA MIGRACIÓN

-- 3. Marca de ejecución (aplicación única) ------------------------------------------------
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
values (null, null, 'aplicar_sql_13', 'migracion', '${VERSION}',
        jsonb_build_object('sql', '13-cifrado-en-origen',
                           'huella_migracion', '${huellaMigracion}',
                           'estado_previo', (select resultado from gsb_estado_previo where orden = 99)));

-- 4. Verificaciones (antes del COMMIT) -------------------------------------------------
create temp table gsb_estado_final on commit preserve rows as
${consulta};

create temp table gsb_huella_final on commit drop as
${huellas13};

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado previo: ' || (select resultado from gsb_estado_previo where orden = 99), true, null
union all
select 2, 'Estado posterior APLICADA (consulta 14)',
       (select resultado from gsb_estado_final where orden = 99) = 'APLICADA',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 3, 'Consulta 11 (SQL 10): ${ESTADO_CIFRADO}',
       (select resultado from gsb_estado_final where orden = 2) = '${ESTADO_CIFRADO}',
       (select resultado from gsb_estado_final where orden = 2)
union all
select 4, 'gsb_copias sin inicio de sesión y clave pública sin establecer (no se activa nada)',
       not (select rolcanlogin from pg_roles where rolname = 'gsb_copias')
       and (select resultado from gsb_estado_final where orden = 11) = 'sin establecer', null
union all
select 5, 'Auditoría anterior intacta; añadida solo 1 marca', ${auditoria('aplicar_sql_13')}, null;

${cambios}

${comunes}

${abortarSi(5 + 4 + N_ESTADO, 'Verificaciones fallidas')}

insert into gsb_verificacion values (200, 'INTERVENCIÓN COMPLETADA', true, null);

commit;

-- Resultado (ya calculado antes del COMMIT). Todas las filas deben decir «OK».
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
`;

  // ------------------------------------------------------------------ 15 · reversión
  const sql15 = `-- =============================================================================
-- GSB-148 · REVERSIÓN DE EMERGENCIA DE 13 (VUELTA AL ESTADO DE SQL 10) · proyecto gfijpxokvfbekuqxyjgm
${fecha}
--
-- SOLO con autorización expresa y SOLO si 14 dice «APLICADA» y se decide deshacer la migración.
-- No hace falta para «recuperar» una respuesta perdida: para eso basta con ejecutar 14.
--
-- Deshace el CÓDIGO de la migración ${VERSION} y deja exactamente el estado de SQL 10:
--   · PRIMERO quita el inicio de sesión de gsb_copias (NOLOGIN, sin contraseña): el estado de
--     SQL 10 vuelve a darle lectura en claro, así que nunca queda activo;
--   · borra las 6 funciones nuevas, la vista gsb.copias_fotos_esperadas y la tabla
--     gsb.copias_clave_publica (la clave es PÚBLICA; su identificador queda en la auditoría);
--   · restaura gsb.activar_credencial_copias y gsb.copias_tablas_sin_politica, y la lectura de
--     gsb_copias (privilegios y políticas copias_lectura), copiados LITERALMENTE de 20261207100000.
-- NO toca incidencias, fotos, contactos, historial, equipo ni configuración, y NO borra ni modifica
-- ninguna fila de la auditoría. Añade la marca «revertir_sql_13». Aborta si gsb_copias tiene una
-- sesión abierta (una copia en curso).
-- DESPUÉS: borrar los secretos GSB_COPIA_DB_URL y GSB_COPIA_FOTOS_CLAVE (GitHub y Supabase): la
-- copia diaria queda inactiva (docs/procedimiento-sql-13.md).
-- Mismo criterio de lectura del resultado que 13 (ABORTADO = nada aplicado; incierto → 14).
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
  ${sesion}
end
$$;

create temp table gsb_huella_inicial on commit drop as
${huellas13};

-- Primero, sin inicio de sesión: la credencial no puede usarse durante ni después de la reversión.
alter role gsb_copias with nologin password null;

drop function api.servidor_cifrar_para_copia(bytea);
drop function api.servidor_foto_para_copia(text);
drop function gsb.exportar_copia_fotos_esperadas();
drop view gsb.copias_fotos_esperadas;
drop function gsb.exportar_copia_cifrada(integer);
drop function gsb.copias_clave_id();
drop function gsb.establecer_clave_copias(text);
drop table gsb.copias_clave_publica;

-- >>> INICIO DEL ESTADO DE SQL 10 (copia literal de ${MIGRACION_10.split('/').pop()})
${lectura10}

${sentencia(mig10, cab.sinPolitica)}

${sentencia(mig10, cab.activar)}

revoke all on function gsb.copias_tablas_sin_politica() from public, anon, authenticated;
grant execute on function gsb.copias_tablas_sin_politica() to gsb_copias;
-- <<< FIN DEL ESTADO DE SQL 10

insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
values (null, null, 'revertir_sql_13', 'migracion', '${VERSION}', jsonb_build_object('sql', '15-reversion-13'));

create temp table gsb_estado_final on commit preserve rows as
${consulta};

create temp table gsb_huella_final on commit drop as
${huellas13};

create temp table gsb_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit preserve rows;

insert into gsb_verificacion
select 1, 'Estado posterior NO APLICADA (revertida) (consulta 14)',
       (select resultado from gsb_estado_final where orden = 99) = 'NO APLICADA (revertida)',
       (select resultado from gsb_estado_final where orden = 99)
union all
select 2, 'Consulta 11 (SQL 10): APLICADA',
       (select resultado from gsb_estado_final where orden = 2) = 'APLICADA',
       (select resultado from gsb_estado_final where orden = 2)
union all
select 3, 'gsb_copias sin inicio de sesión (NOLOGIN; contraseña anulada)',
       not (select rolcanlogin from pg_roles where rolname = 'gsb_copias'), null
union all
select 4, 'Auditoría anterior intacta; añadida solo la marca de reversión', ${auditoria('revertir_sql_13')}, null;

${cambios}

${comunes}

${abortarSi(4 + 4 + N_ESTADO, 'Verificaciones fallidas')}

insert into gsb_verificacion values (200, 'REVERSIÓN COMPLETADA', true, null);

commit;

select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_verificacion order by orden;
`;

  return { [SALIDAS.aplicar]: sql13, [SALIDAS.estado]: sql14, [SALIDAS.revertir]: sql15 };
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
      console.error(`Desfasado: ${ruta} (ejecuta node scripts/sql-manual/generar-13.mjs)`);
      desfasados++;
    } else {
      writeFileSync(destino, contenido);
      console.log(`Escrito: ${ruta}`);
    }
  }
  if (desfasados) process.exit(1);
}
