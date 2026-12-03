-- BLOQUE 3 de 11 · Migración 2 (20261203100100_incidencias.sql), parte 1 de 4
begin;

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

commit;
select 'Bloque 3 de 11 aplicado correctamente' as resultado;
