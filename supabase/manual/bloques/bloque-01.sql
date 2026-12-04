-- BLOQUE 1 de 11 · Migración 1 (20261203100000_fundamentos.sql), parte 1 de 2
begin;

create extension if not exists pgcrypto with schema extensions;

create schema if not exists gsb;

create schema if not exists api;

comment on schema gsb is 'Guadarrama sin barreras: datos. No exponer en la API.';

comment on schema api is 'Guadarrama sin barreras: funciones públicas y de equipo (RPC).';

revoke all on schema gsb from public;

revoke all on schema api from public;

alter default privileges in schema gsb revoke all on tables from public;

alter default privileges in schema gsb revoke all on functions from public;

alter default privileges in schema api revoke all on functions from public;

grant usage on schema api to anon, authenticated, service_role;

grant usage on schema gsb to authenticated, service_role;

create type gsb.rol_equipo as enum ('moderador', 'administrador');

create type gsb.estado_incidencia as enum (
  'pendiente_revision', -- recibida, sin validar (nunca pública)
  'publicada',          -- DETECTAR: validada y visible
  'documentada',        -- DOCUMENTAR: documentación completa
  'comunicada',         -- trasladada al Ayuntamiento
  'en_proceso',         -- el Ayuntamiento actúa
  'solucionada',        -- SOLUCIONAR: solo con comprobación registrada
  'rechazada',          -- no se publica
  'duplicada'           -- no se publica; remite a otra incidencia
);

create type gsb.perfil_accesibilidad as enum (
  'movilidad_reducida',
  'discapacidad_fisica',
  'discapacidad_visual',
  'discapacidad_auditiva',
  'discapacidad_cognitiva',
  'personas_mayores',
  'carritos_infantiles'
);

create type gsb.tipo_foto as enum ('antes', 'despues');

create type gsb.estado_moderacion as enum ('pendiente', 'aprobada', 'rechazada');

create type gsb.autor_actuacion as enum ('vxg', 'ayuntamiento');

create type gsb.resultado_comprobacion as enum ('resuelta', 'parcial', 'no_resuelta');

create type gsb.metodo_comprobacion as enum (
  'visita_presencial',
  'fotografia_despues',
  'acreditacion_ayuntamiento'
);

create table gsb.configuracion (
  clave text primary key,
  valor jsonb not null,
  descripcion text not null,
  aprobado_por_vxg boolean not null default false,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid
);

alter table gsb.configuracion enable row level security;

insert into gsb.configuracion (clave, valor, descripcion) values
  ('conservacion_contactos_dias', '365',
   'Días que se conservan los datos de contacto tras cerrar la incidencia. PROVISIONAL: pendiente de aprobación por VXG.'),
  ('conservacion_fotos_rechazadas_dias', '30',
   'Días que se conservan las fotografías rechazadas antes de eliminarlas. PROVISIONAL: pendiente de aprobación por VXG.'),
  ('conservacion_intentos_seguimiento_dias', '7',
   'Días que se conservan los registros de intentos fallidos de seguimiento. PROVISIONAL.'),
  ('limites_municipio',
   '{"lat_min": 40.62, "lat_max": 40.78, "lng_min": -4.20, "lng_max": -3.98}',
   'Rectángulo PROVISIONAL que contiene el término municipal. Debe sustituirse por el polígono oficial verificado (RF-02) antes del lanzamiento.'),
  ('seguimiento_max_fallos', '10',
   'Intentos fallidos de consulta de seguimiento permitidos por cliente y ventana.'),
  ('seguimiento_ventana_minutos', '15',
   'Ventana de tiempo para contar intentos fallidos de seguimiento.'),
  ('seguimiento_max_fallos_globales_minuto', '600',
   'Intentos fallidos de seguimiento permitidos por minuto entre todos los clientes. Un valor bajo protege más contra la enumeración distribuida, pero facilita bloquear el servicio a todo el mundo.'),
  ('contactos_max_consultas_hora', '30',
   'Consultas de datos de contacto permitidas por miembro del equipo y hora.'),
  ('max_fotos_por_tipo', '6',
   'Máximo de fotografías por incidencia y tipo (antes/después).');

insert into gsb.configuracion (clave, valor, descripcion, aprobado_por_vxg) values
  ('sal_seudonimizacion',
   to_jsonb(encode(extensions.gen_random_bytes(32), 'hex')),
   'Sal aleatoria generada en la instalación. No es una credencial; no se muestra fuera de la base de datos.',
   true);

create or replace function gsb.config(p_clave text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select valor from gsb.configuracion where clave = p_clave
$$;

create table gsb.miembros_equipo (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  rol gsb.rol_equipo not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  revocado_en timestamptz,
  revocado_por uuid,
  constraint revocacion_coherente check (activo or revocado_en is not null)
);

alter table gsb.miembros_equipo enable row level security;

create table gsb.auditoria (
  id bigint generated always as identity primary key,
  usuario_id uuid,
  rol_en_el_momento gsb.rol_equipo,
  accion text not null,
  entidad text not null,
  entidad_id text,
  detalles jsonb not null default '{}',
  creado_en timestamptz not null default now()
);

alter table gsb.auditoria enable row level security;

create index auditoria_usuario_fecha on gsb.auditoria (usuario_id, creado_en);

create index auditoria_entidad on gsb.auditoria (entidad, entidad_id);

create or replace function gsb.impedir_modificacion() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'La tabla % es de solo inserción: no se permite %', tg_table_name, tg_op
    using errcode = 'insufficient_privilege';
end
$$;

create trigger auditoria_solo_insercion
  before update or delete on gsb.auditoria
  for each row execute function gsb.impedir_modificacion();

create trigger auditoria_sin_truncate
  before truncate on gsb.auditoria
  for each statement execute function gsb.impedir_modificacion();

create or replace function gsb.mfa_verificado() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create or replace function gsb.rol_actual() returns gsb.rol_equipo
language sql stable security definer set search_path = '' as $$
  select m.rol
  from gsb.miembros_equipo m
  where m.usuario_id = auth.uid() and m.activo
$$;

create or replace function gsb.es_moderador() returns boolean
language sql stable security definer set search_path = '' as $$
  select gsb.mfa_verificado() and gsb.rol_actual() is not null
$$;

create or replace function gsb.es_administrador() returns boolean
language sql stable security definer set search_path = '' as $$
  select gsb.mfa_verificado() and gsb.rol_actual() = 'administrador'
$$;

commit;
select 'Bloque 1 de 11 aplicado correctamente' as resultado;
