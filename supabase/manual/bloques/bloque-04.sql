-- BLOQUE 4 de 11 · Migración 2 (20261203100100_incidencias.sql), parte 2 de 4
begin;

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

create table gsb.actuaciones (
  id uuid primary key default gen_random_uuid(),
  incidencia_id uuid not null references gsb.incidencias (id),
  autor gsb.autor_actuacion not null,
  descripcion text not null check (char_length(btrim(descripcion)) between 5 and 2000),
  fecha date not null,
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

commit;
select 'Bloque 4 de 11 aplicado correctamente' as resultado;
