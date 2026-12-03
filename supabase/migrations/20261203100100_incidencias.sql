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
