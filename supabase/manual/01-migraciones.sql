-- =============================================================================
-- Guadarrama sin barreras · PLAN B · Las 5 migraciones en un solo archivo
-- Pegar ENTERO en Supabase → SQL Editor → New query → Run. Ejecutar UNA sola vez.
-- Generado a partir de supabase/migrations/ (no editar a mano).
-- =============================================================================


begin;

-- >>>>> 20261203100000_fundamentos.sql
-- =============================================================================
-- Guadarrama sin barreras · Migración 1 · Fundamentos
--
-- Esquemas:
--   gsb  → datos (tablas). NO debe exponerse en la API de Supabase.
--   api  → funciones invocables por la web (anon / authenticated) vía RPC.
--          En Supabase: Settings → API → Exposed schemas: añadir "api".
--
-- Principios (ver docs/seguridad.md y ADR-0009 a ADR-0014):
--   · RLS activado en todas las tablas.
--   · anon y authenticated no tienen privilegios de escritura sobre ninguna tabla:
--     toda modificación pasa por funciones SECURITY DEFINER que validan permisos,
--     escriben historial y auditoría de forma atómica.
--   · Los permisos de equipo se comprueban en cada llamada contra la tabla
--     gsb.miembros_equipo (no contra el JWT), por lo que la revocación es inmediata.
--   · Toda operación de equipo exige MFA verificado (claim aal = 'aal2').
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists gsb;
create schema if not exists api;

comment on schema gsb is 'Guadarrama sin barreras: datos. No exponer en la API.';
comment on schema api is 'Guadarrama sin barreras: funciones públicas y de equipo (RPC).';

-- Nadie, salvo el propietario, obtiene privilegios por defecto.
revoke all on schema gsb from public;
revoke all on schema api from public;
alter default privileges in schema gsb revoke all on tables from public;
alter default privileges in schema gsb revoke all on functions from public;
alter default privileges in schema api revoke all on functions from public;

grant usage on schema api to anon, authenticated, service_role;
grant usage on schema gsb to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Configuración (valores ajustables sin migración)
-- -----------------------------------------------------------------------------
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

-- Sal aleatoria para seudonimizar la clave de cliente en los intentos de seguimiento.
insert into gsb.configuracion (clave, valor, descripcion, aprobado_por_vxg) values
  ('sal_seudonimizacion',
   to_jsonb(encode(extensions.gen_random_bytes(32), 'hex')),
   'Sal aleatoria generada en la instalación. No es una credencial; no se muestra fuera de la base de datos.',
   true);

create or replace function gsb.config(p_clave text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select valor from gsb.configuracion where clave = p_clave
$$;

-- -----------------------------------------------------------------------------
-- Equipo: moderadores y administradores
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Auditoría (solo inserción)
-- -----------------------------------------------------------------------------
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

-- Impide modificar o borrar registros de solo inserción (auditoría, historial...).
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

-- -----------------------------------------------------------------------------
-- Funciones de autorización
-- -----------------------------------------------------------------------------

-- MFA verificado en la sesión actual (Supabase Auth: claim aal = 'aal2').
create or replace function gsb.mfa_verificado() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- Rol activo del usuario actual, sin tener en cuenta MFA.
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

-- Lanza una excepción si el usuario no tiene el permiso requerido.
create or replace function gsb.exigir_moderador() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or gsb.rol_actual() is null then
    raise exception 'Operación reservada al equipo de moderación' using errcode = 'insufficient_privilege';
  end if;
  if not gsb.mfa_verificado() then
    raise exception 'Se requiere autenticación multifactor (aal2)' using errcode = 'insufficient_privilege';
  end if;
end
$$;

create or replace function gsb.exigir_administrador() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or gsb.rol_actual() is distinct from 'administrador' then
    raise exception 'Operación reservada a administradores' using errcode = 'insufficient_privilege';
  end if;
  if not gsb.mfa_verificado() then
    raise exception 'Se requiere autenticación multifactor (aal2)' using errcode = 'insufficient_privilege';
  end if;
end
$$;

create or replace function gsb.auditar(
  p_accion text, p_entidad text, p_entidad_id text, p_detalles jsonb default '{}'
) returns void
language sql security definer set search_path = '' as $$
  insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
  values (auth.uid(), gsb.rol_actual(), p_accion, p_entidad, p_entidad_id, coalesce(p_detalles, '{}'))
$$;

-- -----------------------------------------------------------------------------
-- Políticas RLS (lectura directa; ninguna escritura directa)
-- -----------------------------------------------------------------------------
create policy miembros_lectura_admin on gsb.miembros_equipo
  for select to authenticated using (gsb.es_administrador());
create policy miembros_lectura_propia on gsb.miembros_equipo
  for select to authenticated using (usuario_id = auth.uid());

create policy auditoria_lectura_admin on gsb.auditoria
  for select to authenticated using (gsb.es_administrador());

create policy configuracion_lectura_admin on gsb.configuracion
  for select to authenticated
  using (gsb.es_administrador() and clave <> 'sal_seudonimizacion');

grant select on gsb.miembros_equipo, gsb.auditoria to authenticated;
grant select (clave, valor, descripcion, aprobado_por_vxg, actualizado_en)
  on gsb.configuracion to authenticated;

grant execute on function
  gsb.mfa_verificado(), gsb.rol_actual(), gsb.es_moderador(), gsb.es_administrador()
  to authenticated, service_role;

-- >>>>> 20261203100100_incidencias.sql
-- =============================================================================
-- Guadarrama sin barreras · Migración 2 · Incidencias, fotos, actuaciones e historial
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Categorías (catálogo ampliable desde la administración)
-- -----------------------------------------------------------------------------
create table gsb.categorias (
  id smallint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nombre text not null unique check (char_length(btrim(nombre)) between 3 and 80),
  descripcion text check (char_length(descripcion) <= 500),
  orden smallint not null default 100,
  activa boolean not null default true,
  creada_en timestamptz not null default now()
);
alter table gsb.categorias enable row level security;

-- Clasificación inicial aprobada provisionalmente (GSB-008 §3).
insert into gsb.categorias (slug, nombre, orden) values
  ('aceras-pavimentos', 'Aceras y pavimentos', 10),
  ('vados-rebajes', 'Vados y rebajes', 20),
  ('escalones-sin-rampa', 'Escalones y ausencia de rampas', 30),
  ('rampas-inadecuadas', 'Rampas inadecuadas', 40),
  ('obstaculos-via-publica', 'Obstáculos en la vía pública', 50),
  ('pasos-peatones', 'Pasos de peatones', 60),
  ('aparcamiento-pmr', 'Aparcamientos para personas con movilidad reducida', 70),
  ('accesos-edificios-publicos', 'Accesos a edificios públicos', 80),
  ('paradas-transporte', 'Paradas y transporte público', 90),
  ('parques-espacios-publicos', 'Parques y espacios públicos', 100),
  ('senalizacion-iluminacion', 'Señalización e iluminación', 110),
  ('barreras-visuales', 'Barreras visuales', 120),
  ('barreras-auditivas', 'Barreras auditivas', 130),
  ('barreras-cognitivas', 'Barreras cognitivas y de comprensión', 140),
  ('otras', 'Otras barreras de accesibilidad', 150);

-- -----------------------------------------------------------------------------
-- Códigos
-- -----------------------------------------------------------------------------

-- Contador por año para el código público. La actualización atómica con
-- ON CONFLICT ... DO UPDATE serializa las peticiones concurrentes sobre la fila.
create table gsb.contadores_codigo (
  anio integer primary key check (anio between 2000 and 2999),
  ultimo integer not null check (ultimo > 0)
);
alter table gsb.contadores_codigo enable row level security;

create or replace function gsb.siguiente_codigo_publico() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_anio integer := extract(year from (now() at time zone 'Europe/Madrid'))::integer;
  v_numero integer;
begin
  insert into gsb.contadores_codigo as c (anio, ultimo) values (v_anio, 1)
  on conflict (anio) do update set ultimo = c.ultimo + 1
  returning ultimo into v_numero;
  return format('GSB-%s-%s', v_anio, lpad(v_numero::text, 6, '0'));
end
$$;

-- Base32 de Crockford (sin I, L, O, U para evitar confusiones al leer o dictar).
create or replace function gsb.base32_crockford(p_datos bytea) returns text
language plpgsql immutable strict set search_path = '' as $$
declare
  v_alfabeto constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bits integer := 0;
  v_valor integer := 0;
  v_salida text := '';
begin
  for i in 0 .. length(p_datos) - 1 loop
    v_valor := (v_valor << 8) | get_byte(p_datos, i);
    v_bits := v_bits + 8;
    while v_bits >= 5 loop
      v_salida := v_salida || substr(v_alfabeto, ((v_valor >> (v_bits - 5)) & 31) + 1, 1);
      v_bits := v_bits - 5;
    end loop;
    v_valor := v_valor & ((1 << v_bits) - 1);
  end loop;
  if v_bits > 0 then
    v_salida := v_salida || substr(v_alfabeto, ((v_valor << (5 - v_bits)) & 31) + 1, 1);
  end if;
  return v_salida;
end
$$;

-- Normaliza un código privado introducido por una persona: mayúsculas, sin
-- separadores y con las equivalencias de Crockford (O→0, I/L→1).
-- Devuelve NULL si el formato no es válido (26 caracteres = 128 bits).
create or replace function gsb.normalizar_codigo_seguimiento(p_codigo text) returns text
language sql immutable set search_path = '' as $$
  select case when v ~ '^[0-9A-HJKMNP-TV-Z]{26}$' then v end
  from (
    select translate(upper(regexp_replace(coalesce(p_codigo, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011') as v
  ) t
$$;

create or replace function gsb.hash_codigo_seguimiento(p_codigo_normalizado text) returns bytea
language sql immutable strict set search_path = '' as $$
  select extensions.digest(convert_to(p_codigo_normalizado, 'UTF8'), 'sha256')
$$;

-- Genera un código privado de 128 bits con generador criptográfico.
create or replace function gsb.generar_codigo_seguimiento() returns text
language sql volatile set search_path = '' as $$
  select gsb.base32_crockford(extensions.gen_random_bytes(16))
$$;

create or replace function gsb.formatear_codigo_seguimiento(p_codigo_normalizado text) returns text
language sql immutable strict set search_path = '' as $$
  select concat_ws('-',
    substr(p_codigo_normalizado, 1, 5), substr(p_codigo_normalizado, 6, 5),
    substr(p_codigo_normalizado, 11, 5), substr(p_codigo_normalizado, 16, 5),
    substr(p_codigo_normalizado, 21, 6))
$$;

-- -----------------------------------------------------------------------------
-- Incidencias
-- -----------------------------------------------------------------------------
create table gsb.incidencias (
  id uuid primary key default gen_random_uuid(),
  codigo_publico text not null unique check (codigo_publico ~ '^GSB-[0-9]{4}-[0-9]{6,}$'),
  codigo_seguimiento_hash bytea not null unique check (length(codigo_seguimiento_hash) = 32),
  titulo text not null check (char_length(btrim(titulo)) between 5 and 120),
  descripcion text not null check (char_length(btrim(descripcion)) between 10 and 4000),
  lat numeric(9, 6) not null check (lat between -90 and 90),
  lng numeric(9, 6) not null check (lng between -180 and 180),
  referencia_lugar text check (char_length(referencia_lugar) <= 500),
  perfiles_afectados gsb.perfil_accesibilidad[] not null default '{}',
  foto_no_aportada boolean not null default false,
  motivo_sin_foto text check (char_length(motivo_sin_foto) <= 1000),
  estado gsb.estado_incidencia not null default 'pendiente_revision',
  gravedad smallint check (gravedad between 1 and 3),
  duplicada_de uuid references gsb.incidencias (id),
  nota_publica text check (char_length(nota_publica) <= 2000),
  nota_interna text check (char_length(nota_interna) <= 4000),
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),
  publicada_en timestamptz,
  solucionada_en timestamptz,
  cerrada_en timestamptz,
  constraint duplicada_coherente check ((estado = 'duplicada') = (duplicada_de is not null)),
  constraint no_duplicada_de_si_misma check (duplicada_de is null or duplicada_de <> id)
);
alter table gsb.incidencias enable row level security;
create index incidencias_estado on gsb.incidencias (estado, publicada_en desc);

create table gsb.incidencia_categorias (
  incidencia_id uuid not null references gsb.incidencias (id) on delete cascade,
  categoria_id smallint not null references gsb.categorias (id),
  primary key (incidencia_id, categoria_id)
);
alter table gsb.incidencia_categorias enable row level security;
create index incidencia_categorias_categoria on gsb.incidencia_categorias (categoria_id);

-- Validación de coordenadas contra los límites configurados del municipio.
create or replace function gsb.validar_coordenadas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_lim jsonb := gsb.config('limites_municipio');
begin
  if new.lat < (v_lim ->> 'lat_min')::numeric or new.lat > (v_lim ->> 'lat_max')::numeric
     or new.lng < (v_lim ->> 'lng_min')::numeric or new.lng > (v_lim ->> 'lng_max')::numeric then
    raise exception 'Las coordenadas (%, %) están fuera del término municipal configurado', new.lat, new.lng
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger incidencias_coordenadas
  before insert or update of lat, lng on gsb.incidencias
  for each row execute function gsb.validar_coordenadas();

-- -----------------------------------------------------------------------------
-- Datos de contacto (privados; separados de la incidencia)
-- -----------------------------------------------------------------------------
create table gsb.contactos (
  incidencia_id uuid primary key references gsb.incidencias (id) on delete cascade,
  nombre text check (char_length(nombre) <= 120),
  email text check (email is null or (char_length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  telefono text check (telefono is null or telefono ~ '^[0-9 +()-]{6,20}$'),
  consentimiento_en timestamptz not null,
  creado_en timestamptz not null default now(),
  constraint contacto_con_medio check (email is not null or telefono is not null)
);
alter table gsb.contactos enable row level security;

-- -----------------------------------------------------------------------------
-- Fotografías
-- -----------------------------------------------------------------------------
create table gsb.fotos (
  id uuid primary key default gen_random_uuid(),
  incidencia_id uuid not null references gsb.incidencias (id),
  tipo gsb.tipo_foto not null default 'antes',
  estado_moderacion gsb.estado_moderacion not null default 'pendiente',
  ruta_cuarentena text not null unique check (ruta_cuarentena ~ '^[A-Za-z0-9/_.-]+$'),
  ruta_publica text unique check (ruta_publica ~ '^[A-Za-z0-9/_.-]+$'),
  procesada_en timestamptz,
  texto_alternativo text check (char_length(texto_alternativo) <= 500),
  motivo_rechazo text check (char_length(motivo_rechazo) <= 1000),
  subida_en timestamptz not null default now(),
  moderada_por uuid,
  moderada_en timestamptz,
  -- RF-11: solo se publica una foto recodificada en entorno de confianza y con texto alternativo.
  constraint aprobada_completa check (
    estado_moderacion <> 'aprobada'
    or (procesada_en is not null and ruta_publica is not null
        and char_length(btrim(coalesce(texto_alternativo, ''))) >= 5)
  ),
  constraint rechazada_con_motivo check (
    estado_moderacion <> 'rechazada' or char_length(btrim(coalesce(motivo_rechazo, ''))) >= 3
  )
);
alter table gsb.fotos enable row level security;
create index fotos_incidencia on gsb.fotos (incidencia_id, tipo, estado_moderacion);

create or replace function gsb.limitar_fotos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer := (gsb.config('max_fotos_por_tipo'))::integer;
  v_total integer;
begin
  -- Bloquea la incidencia para que el recuento sea correcto con subidas simultáneas.
  perform 1 from gsb.incidencias where id = new.incidencia_id for update;
  select count(*) into v_total
  from gsb.fotos
  where incidencia_id = new.incidencia_id and tipo = new.tipo and estado_moderacion <> 'rechazada';
  if v_total >= v_max then
    raise exception 'Se ha alcanzado el máximo de % fotografías de tipo "%"', v_max, new.tipo
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger fotos_limite before insert on gsb.fotos
  for each row execute function gsb.limitar_fotos();

-- -----------------------------------------------------------------------------
-- Actuaciones (VXG / Ayuntamiento acreditado) y comprobaciones — solo inserción
-- -----------------------------------------------------------------------------
create table gsb.actuaciones (
  id uuid primary key default gen_random_uuid(),
  incidencia_id uuid not null references gsb.incidencias (id),
  autor gsb.autor_actuacion not null,
  descripcion text not null check (char_length(btrim(descripcion)) between 5 and 2000),
  fecha date not null,
  -- Referencia verificable (n.º de registro, resolución, documento...). Obligatoria
  -- para atribuir una actuación al Ayuntamiento.
  acreditacion text check (char_length(acreditacion) <= 500),
  publica boolean not null default true,
  registrada_por uuid not null,
  registrada_en timestamptz not null default now(),
  constraint ayuntamiento_acreditado check (
    autor <> 'ayuntamiento' or char_length(btrim(coalesce(acreditacion, ''))) >= 3
  )
);
alter table gsb.actuaciones enable row level security;
create index actuaciones_incidencia on gsb.actuaciones (incidencia_id, fecha);

create table gsb.comprobaciones (
  id uuid primary key default gen_random_uuid(),
  incidencia_id uuid not null references gsb.incidencias (id),
  resultado gsb.resultado_comprobacion not null,
  metodo gsb.metodo_comprobacion not null,
  fecha date not null,
  observaciones text check (char_length(observaciones) <= 2000),
  foto_id uuid references gsb.fotos (id),
  comprobada_por uuid not null,
  registrada_en timestamptz not null default clock_timestamp(),
  constraint foto_si_metodo_foto check (metodo <> 'fotografia_despues' or foto_id is not null)
);
alter table gsb.comprobaciones enable row level security;
create index comprobaciones_incidencia on gsb.comprobaciones (incidencia_id, registrada_en);

create or replace function gsb.validar_comprobacion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fecha > (now() at time zone 'Europe/Madrid')::date then
    raise exception 'La fecha de comprobación no puede ser futura' using errcode = 'check_violation';
  end if;
  if new.foto_id is not null and not exists (
    select 1 from gsb.fotos f
    where f.id = new.foto_id and f.incidencia_id = new.incidencia_id
      and f.tipo = 'despues' and f.estado_moderacion = 'aprobada'
  ) then
    raise exception 'La fotografía de comprobación debe ser una foto "después" aprobada de la misma incidencia'
      using errcode = 'check_violation';
  end if;
  return new;
end
$$;

create trigger comprobaciones_validar before insert on gsb.comprobaciones
  for each row execute function gsb.validar_comprobacion();

create trigger actuaciones_solo_insercion before update or delete on gsb.actuaciones
  for each row execute function gsb.impedir_modificacion();
create trigger comprobaciones_solo_insercion before update or delete on gsb.comprobaciones
  for each row execute function gsb.impedir_modificacion();

-- -----------------------------------------------------------------------------
-- Historial de estados — solo inserción y encadenado por hash
-- -----------------------------------------------------------------------------
create table gsb.historial_estados (
  id bigint generated always as identity primary key,
  incidencia_id uuid not null references gsb.incidencias (id),
  estado_anterior gsb.estado_incidencia,
  estado_nuevo gsb.estado_incidencia not null,
  comentario text check (char_length(comentario) <= 2000),
  usuario_id uuid,
  creado_en timestamptz not null,
  hash_anterior bytea,
  hash_registro bytea not null
);
alter table gsb.historial_estados enable row level security;
create index historial_incidencia on gsb.historial_estados (incidencia_id, id);

create or replace function gsb.hash_historial(
  p_hash_anterior bytea, p_incidencia uuid, p_anterior gsb.estado_incidencia,
  p_nuevo gsb.estado_incidencia, p_comentario text, p_usuario uuid, p_creado timestamptz
) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(
    coalesce(p_hash_anterior, ''::bytea) || convert_to(concat_ws('|',
      p_incidencia::text, coalesce(p_anterior::text, ''), p_nuevo::text,
      coalesce(p_comentario, ''), coalesce(p_usuario::text, ''),
      to_char(p_creado at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')), 'UTF8'),
    'sha256')
$$;

create or replace function gsb.encadenar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.creado_en := clock_timestamp();
  select h.hash_registro into new.hash_anterior
  from gsb.historial_estados h
  where h.incidencia_id = new.incidencia_id
  order by h.id desc
  limit 1;
  new.hash_registro := gsb.hash_historial(new.hash_anterior, new.incidencia_id,
    new.estado_anterior, new.estado_nuevo, new.comentario, new.usuario_id, new.creado_en);
  return new;
end
$$;

create trigger historial_encadenar before insert on gsb.historial_estados
  for each row execute function gsb.encadenar_historial();
create trigger historial_solo_insercion before update or delete on gsb.historial_estados
  for each row execute function gsb.impedir_modificacion();
create trigger historial_sin_truncate before truncate on gsb.historial_estados
  for each statement execute function gsb.impedir_modificacion();

-- Recalcula la cadena; devuelve true si ningún registro ha sido alterado.
create or replace function gsb.historial_integro(p_incidencia uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  v_previo bytea := null;
begin
  for r in
    select * from gsb.historial_estados where incidencia_id = p_incidencia order by id
  loop
    if r.hash_anterior is distinct from v_previo
       or r.hash_registro <> gsb.hash_historial(v_previo, r.incidencia_id, r.estado_anterior,
            r.estado_nuevo, r.comentario, r.usuario_id, r.creado_en) then
      return false;
    end if;
    v_previo := r.hash_registro;
  end loop;
  return true;
end
$$;

-- -----------------------------------------------------------------------------
-- Máquina de estados
-- -----------------------------------------------------------------------------
create or replace function gsb.transicion_permitida(
  p_desde gsb.estado_incidencia, p_hasta gsb.estado_incidencia
) returns boolean
language sql immutable set search_path = '' as $$
  select (p_desde, p_hasta) in (
    ('pendiente_revision'::gsb.estado_incidencia, 'publicada'::gsb.estado_incidencia),
    ('pendiente_revision', 'rechazada'),
    ('pendiente_revision', 'duplicada'),
    ('rechazada', 'pendiente_revision'),
    ('publicada', 'documentada'),
    ('publicada', 'comunicada'),
    ('publicada', 'en_proceso'),
    ('publicada', 'solucionada'),
    ('publicada', 'duplicada'),
    ('documentada', 'comunicada'),
    ('documentada', 'en_proceso'),
    ('documentada', 'solucionada'),
    ('documentada', 'duplicada'),
    ('comunicada', 'en_proceso'),
    ('comunicada', 'solucionada'),
    ('en_proceso', 'comunicada'),
    ('en_proceso', 'solucionada'),
    ('solucionada', 'en_proceso')  -- reapertura
  )
$$;

create or replace function gsb.estados_publicos() returns gsb.estado_incidencia[]
language sql immutable set search_path = '' as $$
  select array['publicada', 'documentada', 'comunicada', 'en_proceso', 'solucionada']::gsb.estado_incidencia[]
$$;

create or replace function gsb.validar_cambio_incidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ultima_reapertura timestamptz;
begin
  -- Campos inmutables.
  if new.id <> old.id or new.codigo_publico <> old.codigo_publico
     or new.codigo_seguimiento_hash <> old.codigo_seguimiento_hash or new.creada_en <> old.creada_en then
    raise exception 'No se pueden modificar los identificadores ni la fecha de creación'
      using errcode = 'insufficient_privilege';
  end if;

  new.actualizada_en := now();

  if new.estado is distinct from old.estado then
    if not gsb.transicion_permitida(old.estado, new.estado) then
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

create trigger incidencias_validar_cambio before update on gsb.incidencias
  for each row execute function gsb.validar_cambio_incidencia();

create or replace function gsb.registrar_historial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into gsb.historial_estados (incidencia_id, estado_anterior, estado_nuevo, comentario, usuario_id)
    values (new.id, null, new.estado, 'Incidencia recibida', auth.uid());
  elsif new.estado is distinct from old.estado then
    insert into gsb.historial_estados (incidencia_id, estado_anterior, estado_nuevo, comentario, usuario_id)
    values (new.id, old.estado, new.estado,
            nullif(current_setting('gsb.comentario_cambio', true), ''), auth.uid());
  end if;
  return null;
end
$$;

create trigger incidencias_historial after insert or update of estado on gsb.incidencias
  for each row execute function gsb.registrar_historial();

-- -----------------------------------------------------------------------------
-- Intentos fallidos de consulta de seguimiento (protección contra enumeración)
-- -----------------------------------------------------------------------------
create table gsb.intentos_seguimiento (
  id bigint generated always as identity primary key,
  clave_cliente bytea not null,
  creado_en timestamptz not null default now()
);
alter table gsb.intentos_seguimiento enable row level security;
create index intentos_cliente_fecha on gsb.intentos_seguimiento (clave_cliente, creado_en);
create index intentos_fecha on gsb.intentos_seguimiento (creado_en);

-- -----------------------------------------------------------------------------
-- Funciones del servidor (solo service_role: Edge Functions de fases posteriores)
-- -----------------------------------------------------------------------------

-- Registra una incidencia recibida. Devuelve el código privado EN CLARO una única vez;
-- en la base de datos solo se guarda su hash.
create or replace function gsb.registrar_incidencia(
  p_titulo text,
  p_descripcion text,
  p_lat numeric,
  p_lng numeric,
  p_categorias text[],
  p_perfiles gsb.perfil_accesibilidad[] default '{}',
  p_referencia_lugar text default null,
  p_foto_no_aportada boolean default false,
  p_motivo_sin_foto text default null,
  p_contacto_nombre text default null,
  p_contacto_email text default null,
  p_contacto_telefono text default null,
  p_consentimiento boolean default false
) returns table (incidencia_id uuid, codigo_publico text, codigo_seguimiento text)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_codigo_publico text;
  v_codigo text;
  v_categorias smallint[];
begin
  select array_agg(c.id) into v_categorias
  from gsb.categorias c
  where c.slug = any (p_categorias) and c.activa;

  if coalesce(cardinality(v_categorias), 0) = 0
     or cardinality(v_categorias) <> (select count(distinct s) from unnest(p_categorias) s) then
    raise exception 'Hay que indicar al menos una categoría válida y activa' using errcode = 'check_violation';
  end if;

  if (p_contacto_email is not null or p_contacto_telefono is not null) and not coalesce(p_consentimiento, false) then
    raise exception 'Para guardar datos de contacto es necesario el consentimiento expreso'
      using errcode = 'check_violation';
  end if;

  v_codigo := gsb.generar_codigo_seguimiento();
  v_codigo_publico := gsb.siguiente_codigo_publico();

  insert into gsb.incidencias (
    codigo_publico, codigo_seguimiento_hash, titulo, descripcion, lat, lng,
    referencia_lugar, perfiles_afectados, foto_no_aportada, motivo_sin_foto
  ) values (
    v_codigo_publico, gsb.hash_codigo_seguimiento(v_codigo), btrim(p_titulo), btrim(p_descripcion),
    p_lat, p_lng, nullif(btrim(p_referencia_lugar), ''), coalesce(p_perfiles, '{}'),
    coalesce(p_foto_no_aportada, false), nullif(btrim(p_motivo_sin_foto), '')
  ) returning id into v_id;

  insert into gsb.incidencia_categorias (incidencia_id, categoria_id)
  select v_id, unnest(v_categorias);

  if p_contacto_email is not null or p_contacto_telefono is not null then
    insert into gsb.contactos (incidencia_id, nombre, email, telefono, consentimiento_en)
    values (v_id, nullif(btrim(p_contacto_nombre), ''), nullif(btrim(p_contacto_email), ''),
            nullif(btrim(p_contacto_telefono), ''), now());
  end if;

  return query select v_id, v_codigo_publico, gsb.formatear_codigo_seguimiento(v_codigo);
end
$$;

-- Registra una foto subida a cuarentena (la subida real la hará una Edge Function).
create or replace function gsb.registrar_foto(
  p_incidencia uuid, p_ruta_cuarentena text, p_tipo gsb.tipo_foto default 'antes'
) returns uuid
language sql security definer set search_path = '' as $$
  insert into gsb.fotos (incidencia_id, tipo, ruta_cuarentena)
  values (p_incidencia, p_tipo, p_ruta_cuarentena)
  returning id
$$;

-- Marca una foto como validada y recodificada en entorno de confianza (RF-11).
create or replace function gsb.marcar_foto_procesada(p_foto uuid, p_ruta_publica text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update gsb.fotos set procesada_en = now(), ruta_publica = p_ruta_publica
  where id = p_foto and estado_moderacion = 'pendiente';
  if not found then
    raise exception 'Foto inexistente o ya moderada' using errcode = 'no_data_found';
  end if;
end
$$;

-- Elimina los datos cuyo plazo de conservación ha vencido. Solo actúa sobre los
-- plazos aprobados por VXG (aprobado_por_vxg = true); los intentos de seguimiento
-- se purgan siempre porque son registros técnicos de seguridad.
create or replace function gsb.purgar_datos_caducados() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_resultado jsonb := '{}';
  v_n integer;
  v_cfg record;
begin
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

  select valor, aprobado_por_vxg into v_cfg from gsb.configuracion where clave = 'conservacion_fotos_rechazadas_dias';
  if v_cfg.aprobado_por_vxg then
    delete from gsb.fotos f
    where f.estado_moderacion = 'rechazada'
      and f.moderada_en < now() - make_interval(days => (v_cfg.valor)::integer)
      and not exists (select 1 from gsb.comprobaciones c where c.foto_id = f.id);
    get diagnostics v_n = row_count;
    v_resultado := v_resultado || jsonb_build_object('fotos_rechazadas', v_n);
  else
    v_resultado := v_resultado || jsonb_build_object('fotos_rechazadas', 'plazo pendiente de aprobación');
  end if;

  delete from gsb.intentos_seguimiento
  where creado_en < now() - make_interval(days => (gsb.config('conservacion_intentos_seguimiento_dias'))::integer);
  get diagnostics v_n = row_count;
  v_resultado := v_resultado || jsonb_build_object('intentos_seguimiento', v_n);

  return v_resultado;
end
$$;

-- -----------------------------------------------------------------------------
-- Lectura directa para el equipo (RLS). Sin escritura directa para nadie.
-- -----------------------------------------------------------------------------
create policy categorias_lectura_equipo on gsb.categorias
  for select to authenticated using (gsb.es_moderador());
create policy incidencias_lectura_equipo on gsb.incidencias
  for select to authenticated using (gsb.es_moderador());
create policy incidencia_categorias_lectura_equipo on gsb.incidencia_categorias
  for select to authenticated using (gsb.es_moderador());
create policy fotos_lectura_equipo on gsb.fotos
  for select to authenticated using (gsb.es_moderador());
create policy actuaciones_lectura_equipo on gsb.actuaciones
  for select to authenticated using (gsb.es_moderador());
create policy comprobaciones_lectura_equipo on gsb.comprobaciones
  for select to authenticated using (gsb.es_moderador());
create policy historial_lectura_equipo on gsb.historial_estados
  for select to authenticated using (gsb.es_moderador());
-- gsb.contactos, gsb.contadores_codigo e gsb.intentos_seguimiento: sin políticas
-- y sin privilegios → inaccesibles salvo a través de funciones auditadas.

grant select on gsb.categorias, gsb.incidencia_categorias, gsb.fotos, gsb.actuaciones,
  gsb.comprobaciones, gsb.historial_estados to authenticated;
-- El hash del código de seguimiento queda fuera de la lectura directa.
grant select (id, codigo_publico, titulo, descripcion, lat, lng, referencia_lugar,
  perfiles_afectados, foto_no_aportada, motivo_sin_foto, estado, gravedad, duplicada_de,
  nota_publica, nota_interna, creada_en, actualizada_en, publicada_en, solucionada_en, cerrada_en)
  on gsb.incidencias to authenticated;

grant execute on function
  gsb.registrar_incidencia(text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  gsb.registrar_foto(uuid, text, gsb.tipo_foto),
  gsb.marcar_foto_procesada(uuid, text),
  gsb.purgar_datos_caducados()
  to service_role;

-- >>>>> 20261203100200_almacenamiento.sql
-- =============================================================================
-- Guadarrama sin barreras · Migración 3 · Almacenamiento de fotografías
--
--   fotos-cuarentena  privado. Fotos recibidas sin validar. Solo lectura para el
--                     equipo con MFA (para moderar). La subida se hará en la F3
--                     mediante URL firmadas emitidas por una Edge Function.
--   fotos-publicas    lectura pública por URL. Solo contiene fotos recodificadas
--                     en entorno de confianza y aprobadas. Escritura solo service_role.
--
-- anon y authenticated NO pueden insertar, modificar ni borrar objetos en ninguno.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('fotos-cuarentena', 'fotos-cuarentena', false, 15728640,
   array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']),
  ('fotos-publicas', 'fotos-publicas', true, 5242880,
   array['image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy gsb_cuarentena_lectura_equipo on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos-cuarentena' and gsb.es_moderador());

-- >>>>> 20261203100300_api.sql
-- =============================================================================
-- Guadarrama sin barreras · Migración 4 · API (funciones RPC)
--
-- Públicas (anon y authenticated): solo devuelven datos de incidencias en estado
--   público, sin datos de contacto, hashes, notas internas ni identificadores de
--   usuarios. Resultados paginados con límite máximo.
-- De equipo (authenticated): comprueban rol activo + MFA en cada llamada, validan
--   reglas, escriben historial y auditoría.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Públicas
-- -----------------------------------------------------------------------------
create or replace function api.categorias()
returns table (slug text, nombre text, descripcion text, orden smallint)
language sql stable security definer set search_path = '' as $$
  select c.slug, c.nombre, c.descripcion, c.orden
  from gsb.categorias c
  where c.activa
  order by c.orden, c.nombre
$$;

create or replace function api.incidencias_publicas(
  p_categoria text default null,
  p_estado text default null,
  p_limite integer default 100,
  p_desplazamiento integer default 0
) returns table (
  codigo_publico text, titulo text, descripcion text, lat numeric, lng numeric,
  referencia_lugar text, estado text, categorias text[], perfiles_afectados text[],
  publicada_en timestamptz, actualizada_en timestamptz, solucionada_en timestamptz,
  nota_publica text
)
language sql stable security definer set search_path = '' as $$
  select i.codigo_publico, i.titulo, i.descripcion, i.lat, i.lng, i.referencia_lugar,
         i.estado::text,
         array(select c.slug from gsb.incidencia_categorias ic
               join gsb.categorias c on c.id = ic.categoria_id
               where ic.incidencia_id = i.id order by c.orden),
         i.perfiles_afectados::text[],
         i.publicada_en, i.actualizada_en, i.solucionada_en, i.nota_publica
  from gsb.incidencias i
  where i.estado = any (gsb.estados_publicos())
    and (p_estado is null or i.estado::text = p_estado)
    and (p_categoria is null or exists (
      select 1 from gsb.incidencia_categorias ic join gsb.categorias c on c.id = ic.categoria_id
      where ic.incidencia_id = i.id and c.slug = p_categoria))
  order by i.publicada_en desc, i.codigo_publico
  limit least(greatest(coalesce(p_limite, 100), 1), 200)
  offset least(greatest(coalesce(p_desplazamiento, 0), 0), 100000)
$$;

create or replace function api.incidencia_publica(p_codigo text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'codigo_publico', i.codigo_publico,
    'titulo', i.titulo,
    'descripcion', i.descripcion,
    'lat', i.lat,
    'lng', i.lng,
    'referencia_lugar', i.referencia_lugar,
    'estado', i.estado,
    'categorias', array(select c.slug from gsb.incidencia_categorias ic
                        join gsb.categorias c on c.id = ic.categoria_id
                        where ic.incidencia_id = i.id order by c.orden),
    'perfiles_afectados', i.perfiles_afectados,
    'publicada_en', i.publicada_en,
    'actualizada_en', i.actualizada_en,
    'solucionada_en', i.solucionada_en,
    'nota_publica', i.nota_publica,
    'fotos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', f.tipo, 'ruta', f.ruta_publica,
                                          'texto_alternativo', f.texto_alternativo)
                       order by f.tipo, f.subida_en)
      from gsb.fotos f
      where f.incidencia_id = i.id and f.estado_moderacion = 'aprobada'), '[]'),
    'actuaciones', coalesce((
      select jsonb_agg(jsonb_build_object('autor', a.autor, 'descripcion', a.descripcion,
                                          'fecha', a.fecha,
                                          'acreditada', a.autor = 'ayuntamiento')
                       order by a.fecha, a.registrada_en)
      from gsb.actuaciones a
      where a.incidencia_id = i.id and a.publica), '[]'),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object('estado', h.estado_nuevo, 'fecha', h.creado_en) order by h.id)
      from gsb.historial_estados h
      where h.incidencia_id = i.id and h.estado_nuevo = any (gsb.estados_publicos())), '[]')
  )
  from gsb.incidencias i
  where i.codigo_publico = upper(btrim(p_codigo))
    and i.estado = any (gsb.estados_publicos())
$$;

-- Consulta con el código PRIVADO de seguimiento. Protegida contra enumeración:
-- 128 bits de entropía + límite de intentos fallidos por cliente y global.
create or replace function api.consultar_seguimiento(p_codigo text)
returns table (codigo_publico text, estado text, recibida_en timestamptz,
               actualizada_en timestamptz, visible_en_el_mapa boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_normalizado text := gsb.normalizar_codigo_seguimiento(p_codigo);
  v_cabeceras jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_ip text := coalesce(btrim(split_part(v_cabeceras ->> 'x-forwarded-for', ',', 1)), 'sin-cabecera');
  v_clave bytea := extensions.digest(convert_to((gsb.config('sal_seudonimizacion') #>> '{}') || v_ip, 'UTF8'), 'sha256');
  v_ventana interval := make_interval(mins => (gsb.config('seguimiento_ventana_minutos'))::integer);
  v_fallos integer;
  v_fallos_globales integer;
begin
  select count(*) into v_fallos from gsb.intentos_seguimiento
  where clave_cliente = v_clave and creado_en > now() - v_ventana;
  select count(*) into v_fallos_globales from gsb.intentos_seguimiento
  where creado_en > now() - interval '1 minute';

  if v_fallos >= (gsb.config('seguimiento_max_fallos'))::integer or v_fallos_globales >= (gsb.config('seguimiento_max_fallos_globales_minuto'))::integer then
    raise exception 'Demasiados intentos. Inténtalo de nuevo más tarde.' using errcode = 'GS429';
  end if;

  return query
    select i.codigo_publico, i.estado::text, i.creada_en, i.actualizada_en,
           i.estado = any (gsb.estados_publicos())
    from gsb.incidencias i
    where v_normalizado is not null
      and i.codigo_seguimiento_hash = gsb.hash_codigo_seguimiento(v_normalizado);

  if not found then
    insert into gsb.intentos_seguimiento (clave_cliente) values (v_clave);
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- Equipo
-- -----------------------------------------------------------------------------
create or replace function api.mi_perfil()
returns table (rol text, mfa_verificado boolean)
language sql stable security definer set search_path = '' as $$
  select gsb.rol_actual()::text, gsb.mfa_verificado()
$$;

create or replace function api.bandeja_moderacion(
  p_estado text default 'pendiente_revision',
  p_limite integer default 50,
  p_desplazamiento integer default 0
) returns table (
  id uuid, codigo_publico text, titulo text, descripcion text, lat numeric, lng numeric,
  referencia_lugar text, estado text, categorias text[], perfiles_afectados text[],
  foto_no_aportada boolean, motivo_sin_foto text, fotos_pendientes integer,
  creada_en timestamptz, actualizada_en timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  return query
    select i.id, i.codigo_publico, i.titulo, i.descripcion, i.lat, i.lng, i.referencia_lugar,
           i.estado::text,
           array(select c.slug from gsb.incidencia_categorias ic
                 join gsb.categorias c on c.id = ic.categoria_id
                 where ic.incidencia_id = i.id order by c.orden),
           i.perfiles_afectados::text[], i.foto_no_aportada, i.motivo_sin_foto,
           (select count(*)::integer from gsb.fotos f
            where f.incidencia_id = i.id and f.estado_moderacion = 'pendiente'),
           i.creada_en, i.actualizada_en
    from gsb.incidencias i
    where i.estado::text = coalesce(p_estado, 'pendiente_revision')
    order by i.creada_en
    limit least(greatest(coalesce(p_limite, 50), 1), 100)
    offset greatest(coalesce(p_desplazamiento, 0), 0);
end
$$;

create or replace function api.cambiar_estado(
  p_incidencia uuid, p_estado text, p_comentario text, p_duplicada_de uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_anterior gsb.estado_incidencia;
  v_nuevo gsb.estado_incidencia;
begin
  perform gsb.exigir_moderador();
  if char_length(btrim(coalesce(p_comentario, ''))) < 3 then
    raise exception 'El cambio de estado requiere un comentario' using errcode = 'check_violation';
  end if;
  begin
    v_nuevo := p_estado::gsb.estado_incidencia;
  exception when invalid_text_representation then
    raise exception 'Estado desconocido: %', p_estado using errcode = 'check_violation';
  end;

  select estado into v_anterior from gsb.incidencias where id = p_incidencia for update;
  if not found then
    raise exception 'Incidencia inexistente' using errcode = 'no_data_found';
  end if;

  perform set_config('gsb.comentario_cambio', btrim(p_comentario), true);
  update gsb.incidencias
  set estado = v_nuevo,
      duplicada_de = case when v_nuevo = 'duplicada' then p_duplicada_de else duplicada_de end
  where id = p_incidencia;
  perform set_config('gsb.comentario_cambio', '', true);

  perform gsb.auditar('cambiar_estado', 'incidencia', p_incidencia::text,
    jsonb_build_object('de', v_anterior, 'a', v_nuevo, 'comentario', btrim(p_comentario)));
end
$$;

create or replace function api.actualizar_incidencia(
  p_incidencia uuid,
  p_titulo text default null,
  p_descripcion text default null,
  p_referencia_lugar text default null,
  p_categorias text[] default null,
  p_perfiles gsb.perfil_accesibilidad[] default null,
  p_gravedad smallint default null,
  p_nota_publica text default null,
  p_nota_interna text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_categorias smallint[];
begin
  perform gsb.exigir_moderador();
  perform 1 from gsb.incidencias where id = p_incidencia for update;
  if not found then
    raise exception 'Incidencia inexistente' using errcode = 'no_data_found';
  end if;

  update gsb.incidencias set
    titulo = coalesce(btrim(p_titulo), titulo),
    descripcion = coalesce(btrim(p_descripcion), descripcion),
    referencia_lugar = coalesce(p_referencia_lugar, referencia_lugar),
    perfiles_afectados = coalesce(p_perfiles, perfiles_afectados),
    gravedad = coalesce(p_gravedad, gravedad),
    nota_publica = coalesce(p_nota_publica, nota_publica),
    nota_interna = coalesce(p_nota_interna, nota_interna)
  where id = p_incidencia;

  if p_categorias is not null then
    select array_agg(c.id) into v_categorias from gsb.categorias c
    where c.slug = any (p_categorias) and c.activa;
    if coalesce(cardinality(v_categorias), 0) = 0
       or cardinality(v_categorias) <> (select count(distinct s) from unnest(p_categorias) s) then
      raise exception 'Categorías no válidas' using errcode = 'check_violation';
    end if;
    delete from gsb.incidencia_categorias where incidencia_id = p_incidencia;
    insert into gsb.incidencia_categorias (incidencia_id, categoria_id)
    select p_incidencia, unnest(v_categorias);
  end if;

  perform gsb.auditar('actualizar_incidencia', 'incidencia', p_incidencia::text,
    jsonb_strip_nulls(jsonb_build_object(
      'titulo', p_titulo is not null, 'descripcion', p_descripcion is not null,
      'referencia_lugar', p_referencia_lugar is not null, 'categorias', p_categorias,
      'perfiles', p_perfiles, 'gravedad', p_gravedad,
      'nota_publica', p_nota_publica is not null, 'nota_interna', p_nota_interna is not null)));
end
$$;

create or replace function api.moderar_foto(
  p_foto uuid, p_decision text, p_texto_alternativo text default null, p_motivo text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_decision gsb.estado_moderacion;
begin
  perform gsb.exigir_moderador();
  if p_decision not in ('aprobada', 'rechazada') then
    raise exception 'Decisión no válida: %', p_decision using errcode = 'check_violation';
  end if;
  v_decision := p_decision::gsb.estado_moderacion;

  update gsb.fotos set
    estado_moderacion = v_decision,
    texto_alternativo = case when v_decision = 'aprobada' then btrim(p_texto_alternativo) else texto_alternativo end,
    motivo_rechazo = case when v_decision = 'rechazada' then btrim(p_motivo) else null end,
    moderada_por = auth.uid(),
    moderada_en = now()
  where id = p_foto;
  if not found then
    raise exception 'Foto inexistente' using errcode = 'no_data_found';
  end if;

  perform gsb.auditar('moderar_foto', 'foto', p_foto::text,
    jsonb_build_object('decision', v_decision, 'motivo', p_motivo));
end
$$;

create or replace function api.registrar_actuacion(
  p_incidencia uuid, p_autor text, p_descripcion text, p_fecha date,
  p_acreditacion text default null, p_publica boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform gsb.exigir_moderador();
  if p_autor not in ('vxg', 'ayuntamiento') then
    raise exception 'Autor no válido: %', p_autor using errcode = 'check_violation';
  end if;
  insert into gsb.actuaciones (incidencia_id, autor, descripcion, fecha, acreditacion, publica, registrada_por)
  values (p_incidencia, p_autor::gsb.autor_actuacion, btrim(p_descripcion), p_fecha,
          nullif(btrim(p_acreditacion), ''), coalesce(p_publica, true), auth.uid())
  returning id into v_id;
  perform gsb.auditar('registrar_actuacion', 'incidencia', p_incidencia::text,
    jsonb_build_object('actuacion', v_id, 'autor', p_autor));
  return v_id;
end
$$;

create or replace function api.registrar_comprobacion(
  p_incidencia uuid, p_resultado text, p_metodo text, p_fecha date,
  p_observaciones text default null, p_foto uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform gsb.exigir_moderador();
  insert into gsb.comprobaciones (incidencia_id, resultado, metodo, fecha, observaciones, foto_id, comprobada_por)
  values (p_incidencia, p_resultado::gsb.resultado_comprobacion, p_metodo::gsb.metodo_comprobacion,
          p_fecha, nullif(btrim(p_observaciones), ''), p_foto, auth.uid())
  returning id into v_id;
  perform gsb.auditar('registrar_comprobacion', 'incidencia', p_incidencia::text,
    jsonb_build_object('comprobacion', v_id, 'resultado', p_resultado, 'metodo', p_metodo));
  return v_id;
end
$$;

-- Acceso a datos de contacto: auditado y con límite por hora (evita consultas masivas).
create or replace function api.ver_contacto(p_incidencia uuid)
returns table (nombre text, email text, telefono text, consentimiento_en timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_consultas integer;
begin
  perform gsb.exigir_moderador();
  select count(*) into v_consultas from gsb.auditoria
  where usuario_id = auth.uid() and accion = 'ver_contacto' and creado_en > now() - interval '1 hour';
  if v_consultas >= (gsb.config('contactos_max_consultas_hora'))::integer then
    raise exception 'Límite de consultas de datos de contacto alcanzado. Inténtalo más tarde.'
      using errcode = 'GS429';
  end if;
  perform gsb.auditar('ver_contacto', 'incidencia', p_incidencia::text);
  return query
    select c.nombre, c.email, c.telefono, c.consentimiento_en
    from gsb.contactos c where c.incidencia_id = p_incidencia;
end
$$;

create or replace function api.verificar_historial(p_incidencia uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  return gsb.historial_integro(p_incidencia);
end
$$;

-- -----------------------------------------------------------------------------
-- Administración
-- -----------------------------------------------------------------------------
create or replace function api.asignar_rol(p_usuario uuid, p_rol text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rol gsb.rol_equipo;
begin
  perform gsb.exigir_administrador();
  if p_usuario = auth.uid() then
    raise exception 'No puedes modificar tu propio rol' using errcode = 'insufficient_privilege';
  end if;
  if p_rol not in ('moderador', 'administrador') then
    raise exception 'Rol no válido: %', p_rol using errcode = 'check_violation';
  end if;
  v_rol := p_rol::gsb.rol_equipo;
  insert into gsb.miembros_equipo (usuario_id, rol, activo, creado_por)
  values (p_usuario, v_rol, true, auth.uid())
  on conflict (usuario_id) do update set
    rol = excluded.rol, activo = true, revocado_en = null, revocado_por = null;
  perform gsb.auditar('asignar_rol', 'miembro_equipo', p_usuario::text, jsonb_build_object('rol', v_rol));
end
$$;

create or replace function api.revocar_rol(p_usuario uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform gsb.exigir_administrador();
  if p_usuario = auth.uid() then
    raise exception 'No puedes revocar tu propio acceso' using errcode = 'insufficient_privilege';
  end if;
  update gsb.miembros_equipo
  set activo = false, revocado_en = now(), revocado_por = auth.uid()
  where usuario_id = p_usuario and activo;
  if not found then
    raise exception 'El usuario no tiene un rol activo' using errcode = 'no_data_found';
  end if;
  perform gsb.auditar('revocar_rol', 'miembro_equipo', p_usuario::text);
end
$$;

create or replace function api.actualizar_configuracion(
  p_clave text, p_valor jsonb, p_aprobado_por_vxg boolean default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_anterior jsonb;
begin
  perform gsb.exigir_administrador();
  if p_clave = 'sal_seudonimizacion' then
    raise exception 'Esta clave no se puede modificar' using errcode = 'insufficient_privilege';
  end if;
  select valor into v_anterior from gsb.configuracion where clave = p_clave for update;
  if not found then
    raise exception 'Clave de configuración desconocida: %', p_clave using errcode = 'no_data_found';
  end if;
  update gsb.configuracion set
    valor = p_valor,
    aprobado_por_vxg = coalesce(p_aprobado_por_vxg, aprobado_por_vxg),
    actualizado_en = now(),
    actualizado_por = auth.uid()
  where clave = p_clave;
  perform gsb.auditar('actualizar_configuracion', 'configuracion', p_clave,
    jsonb_build_object('anterior', v_anterior, 'nuevo', p_valor, 'aprobado_por_vxg', p_aprobado_por_vxg));
end
$$;

-- -----------------------------------------------------------------------------
-- Privilegios de ejecución
-- -----------------------------------------------------------------------------
revoke all on all functions in schema api from public;
revoke all on all functions in schema gsb from public;

grant execute on function
  api.categorias(),
  api.incidencias_publicas(text, text, integer, integer),
  api.incidencia_publica(text),
  api.consultar_seguimiento(text)
  to anon, authenticated;

grant execute on function
  api.mi_perfil(),
  api.bandeja_moderacion(text, integer, integer),
  api.cambiar_estado(uuid, text, text, uuid),
  api.actualizar_incidencia(uuid, text, text, text, text[], gsb.perfil_accesibilidad[], smallint, text, text),
  api.moderar_foto(uuid, text, text, text),
  api.registrar_actuacion(uuid, text, text, date, text, boolean),
  api.registrar_comprobacion(uuid, text, text, date, text, uuid),
  api.ver_contacto(uuid),
  api.verificar_historial(uuid),
  api.asignar_rol(uuid, text),
  api.revocar_rol(uuid),
  api.actualizar_configuracion(text, jsonb, boolean)
  to authenticated;

-- Funciones auxiliares usadas en políticas RLS (deben poder evaluarse).
grant execute on function
  gsb.mfa_verificado(), gsb.rol_actual(), gsb.es_moderador(), gsb.es_administrador()
  to authenticated, service_role;

-- Funciones del servidor (Edge Functions con service_role).
grant execute on function
  gsb.registrar_incidencia(text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  gsb.registrar_foto(uuid, text, gsb.tipo_foto),
  gsb.marcar_foto_procesada(uuid, text),
  gsb.purgar_datos_caducados()
  to service_role;

-- >>>>> 20261203110000_lanzamiento.sql
-- =============================================================================
-- Guadarrama sin barreras · Migración 5 · Lanzamiento (GSB-012-URG)
--
-- 1. Puente del servidor: funciones `api.servidor_*` que solo puede ejecutar
--    service_role (Edge Functions). El esquema `gsb` no se expone en la API, así
--    que estas envolturas son la única vía de las Edge Functions hacia él.
-- 2. Límite de envíos de incidencias por cliente (IP seudonimizada con sal) y
--    global, contra el abuso del formulario sin registro.
-- 3. Funciones de moderación que faltaban para el panel:
--      api.fotos_moderacion  · fotos (también en cuarentena) de una incidencia
--      api.marcar_sin_foto   · publicar sin foto si todas se rechazan
-- =============================================================================

insert into gsb.configuracion (clave, valor, descripcion) values
  ('envios_max_por_cliente_hora', '5',
   'Incidencias que puede enviar un mismo cliente (IP seudonimizada) por hora.'),
  ('envios_max_globales_hora', '300',
   'Incidencias que se aceptan por hora entre todos los clientes. Freno ante envíos masivos.')
on conflict (clave) do nothing;

-- -----------------------------------------------------------------------------
-- Registro de envíos recientes (solo claves seudonimizadas, nunca la IP)
-- -----------------------------------------------------------------------------
create table gsb.envios_recientes (
  id bigint generated always as identity primary key,
  clave_cliente bytea not null check (length(clave_cliente) = 32),
  creado_en timestamptz not null default now()
);
alter table gsb.envios_recientes enable row level security;
create index envios_recientes_cliente on gsb.envios_recientes (clave_cliente, creado_en);
create index envios_recientes_fecha on gsb.envios_recientes (creado_en);

create or replace function gsb.clave_cliente(p_cliente text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.digest(
    convert_to((gsb.config('sal_seudonimizacion') #>> '{}') || coalesce(nullif(btrim(p_cliente), ''), 'sin-cabecera'), 'UTF8'),
    'sha256')
$$;

-- -----------------------------------------------------------------------------
-- 1. Puente del servidor
-- -----------------------------------------------------------------------------
create or replace function api.servidor_registrar_incidencia(
  p_cliente text,
  p_titulo text,
  p_descripcion text,
  p_lat numeric,
  p_lng numeric,
  p_categorias text[],
  p_perfiles gsb.perfil_accesibilidad[] default '{}',
  p_referencia_lugar text default null,
  p_foto_no_aportada boolean default false,
  p_motivo_sin_foto text default null,
  p_contacto_nombre text default null,
  p_contacto_email text default null,
  p_contacto_telefono text default null,
  p_consentimiento boolean default false
) returns table (incidencia_id uuid, codigo_publico text, codigo_seguimiento text)
language plpgsql security definer set search_path = '' as $$
declare
  v_clave bytea := gsb.clave_cliente(p_cliente);
begin
  -- Limpieza oportunista: el registro solo sirve para la ventana de una hora.
  delete from gsb.envios_recientes where creado_en < now() - interval '1 day';

  if (select count(*) from gsb.envios_recientes
      where clave_cliente = v_clave and creado_en > now() - interval '1 hour')
       >= (gsb.config('envios_max_por_cliente_hora'))::integer
     or (select count(*) from gsb.envios_recientes where creado_en > now() - interval '1 hour')
       >= (gsb.config('envios_max_globales_hora'))::integer then
    raise exception 'Se han recibido demasiados envíos. Inténtalo de nuevo más tarde.' using errcode = 'GS429';
  end if;

  insert into gsb.envios_recientes (clave_cliente) values (v_clave);

  return query select * from gsb.registrar_incidencia(
    p_titulo, p_descripcion, p_lat, p_lng, p_categorias, p_perfiles, p_referencia_lugar,
    p_foto_no_aportada, p_motivo_sin_foto, p_contacto_nombre, p_contacto_email,
    p_contacto_telefono, p_consentimiento);
end
$$;

-- Solo se pueden añadir fotos a incidencias recién recibidas y aún sin revisar.
create or replace function api.servidor_registrar_foto(p_incidencia uuid, p_ruta_cuarentena text)
returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from gsb.incidencias
  where id = p_incidencia and estado = 'pendiente_revision' and creada_en > now() - interval '1 hour';
  if not found then
    raise exception 'La incidencia no admite fotografías' using errcode = 'check_violation';
  end if;
  return gsb.registrar_foto(p_incidencia, p_ruta_cuarentena, 'antes');
end
$$;

-- Datos de una foto pendiente que la Edge Function de moderación necesita para copiarla.
create or replace function api.servidor_foto_pendiente(p_foto uuid)
returns table (incidencia_id uuid, ruta_cuarentena text)
language sql stable security definer set search_path = '' as $$
  select f.incidencia_id, f.ruta_cuarentena from gsb.fotos f
  where f.id = p_foto and f.estado_moderacion = 'pendiente'
$$;

create or replace function api.servidor_marcar_foto_procesada(p_foto uuid, p_ruta_publica text)
returns void
language sql security definer set search_path = '' as $$
  select gsb.marcar_foto_procesada(p_foto, p_ruta_publica)
$$;

-- -----------------------------------------------------------------------------
-- 3. Moderación
-- -----------------------------------------------------------------------------
create or replace function api.fotos_moderacion(p_incidencia uuid)
returns table (
  id uuid, tipo text, estado_moderacion text, ruta_cuarentena text, ruta_publica text,
  texto_alternativo text, motivo_rechazo text, subida_en timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  return query
    select f.id, f.tipo::text, f.estado_moderacion::text, f.ruta_cuarentena, f.ruta_publica,
           f.texto_alternativo, f.motivo_rechazo, f.subida_en
    from gsb.fotos f
    where f.incidencia_id = p_incidencia
    order by f.subida_en, f.id;
end
$$;

-- Permite publicar una incidencia cuyas fotos se han rechazado todas (o que no las tenía).
create or replace function api.marcar_sin_foto(p_incidencia uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform gsb.exigir_moderador();
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Hay que indicar el motivo' using errcode = 'check_violation';
  end if;
  update gsb.incidencias
  set foto_no_aportada = true, motivo_sin_foto = btrim(p_motivo)
  where id = p_incidencia and estado = 'pendiente_revision';
  if not found then
    raise exception 'Incidencia inexistente o ya revisada' using errcode = 'no_data_found';
  end if;
  perform gsb.auditar('marcar_sin_foto', 'incidencia', p_incidencia::text,
    jsonb_build_object('motivo', btrim(p_motivo)));
end
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function
  gsb.clave_cliente(text),
  api.servidor_registrar_incidencia(text, text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  api.servidor_registrar_foto(uuid, text),
  api.servidor_foto_pendiente(uuid),
  api.servidor_marcar_foto_procesada(uuid, text),
  api.fotos_moderacion(uuid),
  api.marcar_sin_foto(uuid, text)
  from public, anon, authenticated;

grant execute on function
  api.servidor_registrar_incidencia(text, text, text, numeric, numeric, text[], gsb.perfil_accesibilidad[], text, boolean, text, text, text, text, boolean),
  api.servidor_registrar_foto(uuid, text),
  api.servidor_foto_pendiente(uuid),
  api.servidor_marcar_foto_procesada(uuid, text)
  to service_role;

grant execute on function
  api.fotos_moderacion(uuid),
  api.marcar_sin_foto(uuid, text)
  to authenticated;

commit;
