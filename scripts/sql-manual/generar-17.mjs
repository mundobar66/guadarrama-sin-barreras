#!/usr/bin/env node
/**
 * GSB-199 · P-40 · Genera los SQL manuales de la migración 20261209100000 (serialización de las
 * operaciones de equipo):
 *
 *   supabase/manual/17-serializar-roles.sql     aplicación ÚNICA (todo o nada, verificada antes del COMMIT)
 *   supabase/manual/18-estado-migracion-17.sql  consulta independiente de SOLO LECTURA
 *   supabase/manual/19-reversion-17.sql         reversión de emergencia a las funciones anteriores
 *
 * Mismo enfoque que 10 y 13, reducido a lo que cambia: dos funciones. Huella del cuerpo = MD5 de
 * prosrc con CRLF → LF (única normalización). La identidad del proyecto NO depende de incidencias
 * concretas (GSB-196 eliminó las de prueba): exige el esquema gsb, current_database() = 'postgres'
 * y el estado posterior a SQL 13 (tabla gsb.copias_clave_publica).
 *
 * Uso: node scripts/sql-manual/generar-17.mjs [--comprobar]
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const leer = (r) => readFileSync(join(raiz, r), 'utf8');
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');
const lf = (s) => s.replace(/\r\n/g, '\n');

export const VERSION = '20261209100000';
export const MIGRACION = `supabase/migrations/${VERSION}_serializar_roles.sql`;
export const ANTERIOR = 'supabase/migrations/20261203100300_api.sql';
export const SALIDAS = {
  aplicar: 'supabase/manual/17-serializar-roles.sql',
  estado: 'supabase/manual/18-estado-migracion-17.sql',
  revertir: 'supabase/manual/19-reversion-17.sql',
};
const CAB = {
  asignar: 'create or replace function api.asignar_rol(',
  revocar: 'create or replace function api.revocar_rol(',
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
  return lf(sql.slice(i, sql.indexOf('$$;', a) + 3));
}

export function generar() {
  const mig = leer(MIGRACION);
  const ant = leer(ANTERIOR);
  const huellaMigracion = md5(lf(mig));
  const nuevo = { asignar: md5(cuerpo(mig, CAB.asignar)), revocar: md5(cuerpo(mig, CAB.revocar)) };
  const previo = { asignar: md5(cuerpo(ant, CAB.asignar)), revocar: md5(cuerpo(ant, CAB.revocar)) };
  const restaurar = [sentencia(ant, CAB.asignar), sentencia(ant, CAB.revocar)].join('\n\n');

  // Consulta de estado: filas (orden, comprobacion, resultado); la 99 resume.
  const consulta = `with
proyecto as (
  select current_database() = 'postgres'
         and to_regnamespace('gsb') is not null and to_regnamespace('api') is not null
         and to_regclass('gsb.miembros_equipo') is not null
         and to_regclass('gsb.copias_clave_publica') is not null as ok
),
dueno as (select c.relowner as oid from pg_class c where c.oid = to_regclass('gsb.incidencias')),
funciones (orden, firma, md5_nuevo, md5_previo) as (
  values (2, 'api.asignar_rol(uuid,text)', '${nuevo.asignar}', '${previo.asignar}'),
         (3, 'api.revocar_rol(uuid)', '${nuevo.revocar}', '${previo.revocar}')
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
  select orden, 'Cuerpo de ' || firma || ' (NUEVO = migración ${VERSION})', cuerpo from ef
  union all
  select 4, 'Seguridad: SECURITY DEFINER, search_path vacío y propietario de gsb.incidencias',
         case when bool_and(seguridad_ok) then 'OK' else 'FALLO' end from ef
  union all
  select 5, 'Permisos: authenticated ejecuta y anon no',
         case when bool_and(permisos_ok) then 'OK' else 'FALLO' end from ef
)
select orden, comprobacion, resultado from filas
union all
select 99, 'ESTADO DE LA MIGRACIÓN ${VERSION} (P-40)',
       case when (select count(*) from filas where orden in (1, 4, 5) and resultado = 'OK') <> 3 then 'DESCONOCIDO'
            when (select bool_and(cuerpo = 'NUEVO') from ef) then 'APLICADA'
            when (select bool_and(cuerpo = 'ANTERIOR') from ef) then 'NO APLICADA'
            else 'DESCONOCIDO' end
order by orden`;

  const estado = `-- =============================================================================
-- GSB-199 · P-40 · ESTADO DE LA MIGRACIÓN ${VERSION} (serialización de roles) · SOLO LECTURA
-- (Archivo GENERADO por scripts/sql-manual/generar-17.mjs: no editar a mano.)
--
-- No modifica nada. Supabase → SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
-- La fila 99 dice APLICADA, NO APLICADA o DESCONOCIDO. Copiar la tabla completa.
-- =============================================================================
${consulta};
`;

  const comunes = () => `
-- Huella de todo lo que no debe cambiar: equipo, factores MFA, demás funciones, auditoría previa.
create temp table gsb_m17_huella on commit drop as
select (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m) as equipo,
       (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from auth.mfa_factors f) as mfa,
       (select md5(string_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text, ''), '|' order by p.oid::regprocedure::text))
          from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
            and p.oid not in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)) as otras,
       (select string_agg(coalesce(p.proacl::text, 'NULL'), '|' order by p.oid::regprocedure::text)
          from pg_proc p where p.oid in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)) as acl,
       (select count(*) from gsb.auditoria) as auditoria,
       (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a) as auditoria_md5;
`;

  const verificar = (esperado, marca) => `
create temp table gsb_m17_final on commit drop as
${consulta};

create temp table gsb_m17_verificacion (orden integer, comprobacion text, ok boolean, detalle text) on commit drop;
insert into gsb_m17_verificacion
select 1, 'Estado posterior: ${esperado}', resultado = '${esperado}', resultado from gsb_m17_final where orden = 99
union all
select 2, 'Equipo y factores MFA sin cambios',
       h.equipo = (select md5(coalesce(string_agg(m::text, '|' order by m.usuario_id), '')) from gsb.miembros_equipo m)
       and h.mfa = (select md5(coalesce(string_agg(f::text, '|' order by f.id), '')) from auth.mfa_factors f), null
from gsb_m17_huella h
union all
select 3, 'Demás funciones de gsb y api sin cambios (cuerpo y permisos)',
       h.otras = (select md5(string_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text, ''), '|' order by p.oid::regprocedure::text))
          from pg_proc p where p.pronamespace in ('gsb'::regnamespace, 'api'::regnamespace)
            and p.oid not in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)), null
from gsb_m17_huella h
union all
select 4, 'Permisos (ACL) de asignar_rol y revocar_rol idénticos a los previos',
       h.acl = (select string_agg(coalesce(p.proacl::text, 'NULL'), '|' order by p.oid::regprocedure::text)
          from pg_proc p where p.oid in ('api.asignar_rol(uuid,text)'::regprocedure, 'api.revocar_rol(uuid)'::regprocedure)), h.acl
from gsb_m17_huella h
union all
select 5, 'Auditoría anterior intacta; añadida solo la marca «${marca}»',
       (select count(*) from gsb.auditoria) = h.auditoria + 1
       and h.auditoria_md5 = (select md5(coalesce(string_agg(a::text, '|' order by a.id), '')) from gsb.auditoria a
                              where a.id <> (select max(id) from gsb.auditoria))
       and (select accion from gsb.auditoria order by id desc limit 1) = '${marca}', null
from gsb_m17_huella h;

do $$
declare
  v_fallos text;
begin
  select string_agg(orden || '. ' || comprobacion || coalesce(' [' || detalle || ']', ''), '; ' order by orden)
         filter (where ok is not true)
  into v_fallos from gsb_m17_verificacion;
  if (select count(*) from gsb_m17_verificacion) <> 5 then
    raise exception 'ABORTADO (ROLLBACK completo): se esperaban 5 verificaciones';
  end if;
  if v_fallos is not null then
    raise exception 'ABORTADO (ROLLBACK completo). Verificaciones fallidas: %', v_fallos;
  end if;
end
$$;

insert into gsb_m17_verificacion values (100, 'INTERVENCIÓN COMPLETADA', true, null);
create temp table gsb_m17_resultado as
select orden, comprobacion, case when ok then 'OK' else 'FALLO' end as resultado, detalle
from gsb_m17_verificacion;

commit;

-- Resultado (ya calculado antes del COMMIT). Todas las filas deben decir «OK».
select orden, comprobacion, resultado, detalle from gsb_m17_resultado order by orden;
`;

  const previa = (requerido, mensajeRepetida) => `
drop table if exists pg_temp.gsb_m17_resultado;
-- 0. Identidad, estado previo y bloqueo -----------------------------------------------
set local lock_timeout = '15s';
create temp table gsb_m17_previo on commit drop as
${consulta};

do $$
declare
  v_estado text := (select resultado from gsb_m17_previo where orden = 99);
begin
  if (select resultado from gsb_m17_previo where orden = 1) <> 'OK' then
    raise exception 'ABORTADO: esta base no es la de Guadarrama sin barreras o no tiene SQL 13 aplicada';
  end if;
  if v_estado = '${mensajeRepetida.estado}' then
    raise exception 'ABORTADO (ROLLBACK completo): ${mensajeRepetida.texto}';
  end if;
  if v_estado <> '${requerido}' then
    raise exception 'ABORTADO (ROLLBACK completo): el estado previo es % (ejecutar 18 y copiar la tabla)', v_estado;
  end if;
end
$$;

-- Ninguna operación de equipo mientras se cambian las funciones (las lecturas siguen).
lock table gsb.miembros_equipo in share row exclusive mode;
`;

  const aplicar = `-- =============================================================================
-- GSB-199 · P-40 · SERIALIZACIÓN DE LAS OPERACIONES DE EQUIPO · proyecto gfijpxokvfbekuqxyjgm
-- (Archivo GENERADO por scripts/sql-manual/generar-17.mjs: no editar a mano.)
--
-- REQUIERE AUTORIZACIÓN EXPRESA. Antes, ejecutar 18-estado-migracion-17.sql: la fila 99 debe
-- decir «NO APLICADA».
--
-- CÓMO EJECUTARLO: Supabase → proyecto gfijpxokvfbekuqxyjgm → SQL Editor → New query → pegar ESTE
-- ARCHIVO COMPLETO → Run.
--
-- CÓMO LEER EL RESULTADO:
--   a) Tabla con las filas 1–5 «OK» y la 100 «INTERVENCIÓN COMPLETADA» → aplicada.
--   b) ERROR que empieza por «ABORTADO» → ROLLBACK: no se ha aplicado nada. Copiar el mensaje.
--   c) Cualquier otro caso → RESULTADO INCIERTO. Ejecutar 18. NO repetir 17 sin consultar 18.
--
-- QUÉ HACE (todo o nada):
--   0. Comprueba el proyecto (sin depender de incidencias concretas) y que el estado es NO APLICADA.
--   1. Bloquea las ESCRITURAS en gsb.miembros_equipo (las lecturas y la moderación siguen).
--   2. Aplica la migración ${VERSION} copiada LITERALMENTE (huella MD5 ${huellaMigracion}).
--   3. Deja la marca «aplicar_sql_17» en la auditoría.
--   4. Verifica ANTES del COMMIT: estado APLICADA, equipo y MFA sin cambios, demás funciones y
--      permisos intactos, ACL de las dos funciones idéntica y auditoría anterior intacta.
-- NO cambia roles, cuentas, MFA, datos ni ninguna otra función.
-- =============================================================================
begin;
${previa('NO APLICADA', { estado: 'APLICADA', texto: 'la migración ya está APLICADA; no se repite (aplicación única)' })}${comunes()}
-- 2. Migración ${VERSION} (copia LITERAL) ---------------------------------------------
${lf(mig).trim()}

-- 3. Marca de la intervención -----------------------------------------------------------------
insert into gsb.auditoria (accion, entidad, entidad_id, detalles)
values ('aplicar_sql_17', 'migracion', '${VERSION}', jsonb_build_object('md5_migracion', '${huellaMigracion}'));

-- 4. Verificación antes del COMMIT --------------------------------------------------------------
${verificar('APLICADA', 'aplicar_sql_17')}`;

  const revertir = `-- =============================================================================
-- GSB-199 · P-40 · REVERSIÓN DE EMERGENCIA DE LA MIGRACIÓN ${VERSION} · proyecto gfijpxokvfbekuqxyjgm
-- (Archivo GENERADO por scripts/sql-manual/generar-17.mjs: no editar a mano.)
--
-- SOLO con autorización expresa y si 17 ha causado un problema. Antes, ejecutar 18: la fila 99
-- debe decir «APLICADA». Restaura LITERALMENTE las funciones de ${ANTERIOR.split('/').pop()}
-- (vuelve el riesgo residual de P-40). Mismas comprobaciones y lectura del resultado que 17.
-- =============================================================================
begin;
${previa('APLICADA', { estado: 'NO APLICADA', texto: 'la migración NO está aplicada; no hay nada que revertir' })}${comunes()}
-- 2. Funciones anteriores (copia LITERAL) -----------------------------------------------------
${restaurar}

-- 3. Marca de la intervención -----------------------------------------------------------------
insert into gsb.auditoria (accion, entidad, entidad_id, detalles)
values ('revertir_sql_17', 'migracion', '${VERSION}', '{}'::jsonb);

-- 4. Verificación antes del COMMIT --------------------------------------------------------------
${verificar('NO APLICADA', 'revertir_sql_17')}`;

  return { [SALIDAS.aplicar]: aplicar, [SALIDAS.estado]: estado, [SALIDAS.revertir]: revertir };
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
      console.error(`Desfasado: ${ruta} (ejecuta node scripts/sql-manual/generar-17.mjs)`);
      desfasados++;
    } else {
      writeFileSync(destino, contenido);
      console.log(`Escrito: ${ruta}`);
    }
  }
  if (desfasados) process.exit(1);
}
