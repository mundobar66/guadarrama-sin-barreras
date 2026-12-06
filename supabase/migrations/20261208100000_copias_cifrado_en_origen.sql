-- =============================================================================
-- GSB-139 · Copias de seguridad cifradas EN ORIGEN (propuesta D de GSB-132, P-41)
--
-- Sustituye la lectura directa de `gsb_copias` (migración 20261207100000) por funciones que
-- devuelven los datos YA CIFRADOS con la clave pública OpenPGP de VXG (pgcrypto). La clave
-- privada la custodia VXG fuera de GitHub y de Supabase. Así:
--   · GitHub solo recibe texto cifrado, recuentos de filas y huellas: nunca datos en claro;
--   · una credencial `gsb_copias` filtrada solo da acceso a texto cifrado;
--   · las fotografías las exporta la función `exportar-fotos` DENTRO de Supabase (sin claves S3)
--     y las cifra esta base de datos con la misma clave pública.
--
-- NO ACTIVA NADA: `gsb_copias` sigue sin poder iniciar sesión, no hay clave pública establecida
-- (sin ella, exportar falla) y no se programa ninguna tarea. Ver docs/copias-de-seguridad.md.
--
-- Requisito de la clave (comprobado en local, GSB-139): OpenPGP con una SUBCLAVE DE CIFRADO RSA
-- (pgcrypto ignora la clave principal y no admite curvas elípticas). Es la estructura «RSA y RSA»
-- de GnuPG y Kleopatra.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. gsb_copias deja de leer las tablas (políticas, privilegios y privilegios por defecto)
-- -----------------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'gsb' loop
    execute format('drop policy if exists copias_lectura on gsb.%I', t.tablename);
  end loop;
end
$$;
revoke select on all tables in schema gsb from gsb_copias;
revoke select on all sequences in schema gsb from gsb_copias;
alter default privileges in schema gsb revoke select on tables from gsb_copias;
alter default privileges in schema gsb revoke select on sequences from gsb_copias;
-- Ya no hay políticas de copia que comprobar.
drop function if exists gsb.copias_tablas_sin_politica();

-- -----------------------------------------------------------------------------
-- 2. Clave pública de las copias (no es secreta; solo la establece la administración técnica)
-- -----------------------------------------------------------------------------
create table gsb.copias_clave_publica (
  id boolean primary key default true check (id),
  clave_armada text not null,
  clave_id text not null check (clave_id ~ '^[0-9A-F]{16}$'),
  establecida_en timestamptz not null default now()
);
alter table gsb.copias_clave_publica enable row level security;
revoke all on gsb.copias_clave_publica from public;

-- La ejecuta la administración técnica en el editor SQL, con autorización, pegando la clave
-- PÚBLICA armada («-----BEGIN PGP PUBLIC KEY BLOCK-----»). Rechaza claves privadas, claves sin
-- subclave de cifrado y claves de curva elíptica, y no guarda nada si falla.
create or replace function gsb.establecer_clave_copias(p_clave text) returns text
language plpgsql set search_path = '' as $$
declare
  v_clave bytea;
  v_id text;
begin
  if p_clave is null or p_clave !~ '-----BEGIN PGP PUBLIC KEY BLOCK-----' then
    raise exception 'ABORTADO: se esperaba una clave PÚBLICA OpenPGP armada (BEGIN PGP PUBLIC KEY BLOCK)';
  end if;
  begin
    v_clave := extensions.dearmor(p_clave);
    v_id := extensions.pgp_key_id(v_clave);
    -- Prueba de cifrado: falla con claves privadas, sin subclave de cifrado o de curva elíptica.
    perform extensions.pgp_pub_encrypt_bytea('\x00'::bytea, v_clave, 'cipher-algo=aes256');
  exception when others then
    raise exception 'ABORTADO: la clave no sirve para cifrar (se necesita una subclave de cifrado RSA): %', sqlerrm;
  end;
  if v_id is null or v_id !~ '^[0-9A-F]{16}$' then
    raise exception 'ABORTADO: identificador de clave no válido';
  end if;
  insert into gsb.copias_clave_publica (id, clave_armada, clave_id)
  values (true, p_clave, v_id)
  on conflict (id) do update
    set clave_armada = excluded.clave_armada, clave_id = excluded.clave_id, establecida_en = now();
  insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
  values (null, null, 'establecer_clave_copias', 'copias', v_id, jsonb_build_object('clave_id', v_id));
  return v_id;
end
$$;

-- Identificador de la subclave con la que se cifran las copias (no es un dato personal).
create or replace function gsb.copias_clave_id() returns text
language sql stable security definer set search_path = '' as $$
  select clave_id from gsb.copias_clave_publica where id
$$;

-- -----------------------------------------------------------------------------
-- 3. Exportación cifrada de TODAS las tablas de gsb
-- -----------------------------------------------------------------------------
-- Cada parte contiene hasta `p_filas_por_parte` filas en JSON (una por línea, `to_jsonb`), comprimida
-- y cifrada (AES-256, OpenPGP con verificación de integridad). Una tabla vacía devuelve una parte
-- con 0 filas, para que la copia demuestre que la incluyó. Solo salen en claro el nombre de la
-- tabla, el número de parte y el número de filas.
-- STABLE: todas las consultas usan la misma instantánea (copia coherente entre tablas).
create or replace function gsb.exportar_copia_cifrada(p_filas_por_parte integer default 2000)
returns table (tabla text, parte integer, filas integer, datos bytea)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_clave bytea;
  t record;
  r record;
  v_hay boolean;
begin
  if p_filas_por_parte is null or p_filas_por_parte < 1 or p_filas_por_parte > 100000 then
    raise exception 'COPIAS: filas por parte fuera de rango (1 a 100000)';
  end if;
  select extensions.dearmor(k.clave_armada) into v_clave from gsb.copias_clave_publica k where k.id;
  if v_clave is null then
    raise exception 'COPIAS: falta la clave pública (gsb.establecer_clave_copias)';
  end if;
  for t in
    select c.relname::text as nombre
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'gsb' and c.relkind in ('r', 'p')
    order by 1
  loop
    v_hay := false;
    for r in execute format(
      'select ((s.n - 1) / $1)::integer as parte, count(*)::integer as filas,
              string_agg(s.j, E''\n'' order by s.n) as txt
       from (select row_number() over () as n, to_jsonb(x)::text as j from gsb.%I x) s
       group by 1 order by 1', t.nombre)
      using p_filas_por_parte
    loop
      v_hay := true;
      tabla := 'gsb.' || t.nombre;
      parte := r.parte;
      filas := r.filas;
      datos := extensions.pgp_pub_encrypt_bytea(convert_to(r.txt, 'UTF8'), v_clave,
                                                'cipher-algo=aes256, compress-algo=1');
      return next;
    end loop;
    if not v_hay then
      tabla := 'gsb.' || t.nombre;
      parte := 0;
      filas := 0;
      datos := extensions.pgp_pub_encrypt_bytea(''::bytea, v_clave, 'cipher-algo=aes256');
      return next;
    end if;
  end loop;
end
$$;

-- Fotografías que la copia DEBE contener (como en GSB-124): el original de TODAS en la cuarentena y
-- la copia publicada de las aprobadas. Solo se devuelve una huella opaca (SHA-256 de
-- «bucket/ruta»), nunca la ruta: la ruta va cifrada dentro de la copia de gsb.fotos.
create or replace view gsb.copias_fotos_esperadas with (security_barrier) as
  select x.bucket, x.ruta,
         encode(extensions.digest(convert_to(x.bucket || '/' || x.ruta, 'UTF8'), 'sha256'), 'hex') as id
  from (
    select 'fotos-cuarentena'::text as bucket, f.ruta_cuarentena as ruta from gsb.fotos f
    union all
    select 'fotos-publicas'::text, f.ruta_publica from gsb.fotos f
    where f.estado_moderacion = 'aprobada' and f.ruta_publica is not null
  ) x;
revoke all on gsb.copias_fotos_esperadas from public;

create or replace function gsb.exportar_copia_fotos_esperadas()
returns table (bucket text, id text)
language sql stable security definer set search_path = '' as $$
  select e.bucket, e.id from gsb.copias_fotos_esperadas e order by 1, 2
$$;

-- -----------------------------------------------------------------------------
-- 4. Servidor (solo `service_role`, desde la función exportar-fotos)
-- -----------------------------------------------------------------------------
-- Traduce la huella opaca a su bucket y ruta, solo si la foto sigue existiendo.
create or replace function api.servidor_foto_para_copia(p_id text)
returns table (bucket text, ruta text)
language sql stable security definer set search_path = '' as $$
  select e.bucket, e.ruta from gsb.copias_fotos_esperadas e
  where p_id ~ '^[0-9a-f]{64}$' and e.id = p_id
  limit 1
$$;

-- Cifra una fotografía con la clave pública de las copias (sin comprimir: ya es JPEG/PNG/WebP).
create or replace function api.servidor_cifrar_para_copia(p_datos bytea) returns bytea
language plpgsql stable security definer set search_path = '' as $$
declare
  v_clave bytea;
begin
  if p_datos is null or octet_length(p_datos) = 0 or octet_length(p_datos) > 6 * 1024 * 1024 then
    raise exception 'COPIAS: tamaño de archivo no válido';
  end if;
  select extensions.dearmor(k.clave_armada) into v_clave from gsb.copias_clave_publica k where k.id;
  if v_clave is null then
    raise exception 'COPIAS: falta la clave pública (gsb.establecer_clave_copias)';
  end if;
  return extensions.pgp_pub_encrypt_bytea(p_datos, v_clave, 'cipher-algo=aes256, compress-algo=0');
end
$$;

-- -----------------------------------------------------------------------------
-- 5. Activación de la credencial: solo con el sistema NUEVO (GSB-148)
-- -----------------------------------------------------------------------------
-- Misma función que en 20261207100000, pero se niega a dar inicio de sesión a gsb_copias si no
-- hay clave pública o si el rol todavía puede leer alguna tabla de gsb (sistema anterior, datos en
-- claro). Conserva sus privilegios: solo la ejecuta la administración técnica.
create or replace function gsb.activar_credencial_copias() returns text
language plpgsql set search_path = '' as $$
declare
  v_legibles integer;
  v_clave text;
begin
  if not exists (select 1 from gsb.copias_clave_publica where id) then
    raise exception 'ABORTADO: falta la clave pública de copias (gsb.establecer_clave_copias)';
  end if;
  select count(*) into v_legibles
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'gsb' and c.relkind in ('r', 'v', 'm', 'p')
    and has_table_privilege('gsb_copias', c.oid, 'SELECT');
  if v_legibles > 0 then
    raise exception 'ABORTADO: gsb_copias todavía puede leer % tablas en claro (sistema anterior)', v_legibles;
  end if;
  v_clave := translate(encode(extensions.gen_random_bytes(30), 'base64'), '+/=', 'kQz');
  execute format('alter role gsb_copias with login password %L', v_clave);
  return v_clave;
end
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function
  gsb.establecer_clave_copias(text),
  gsb.copias_clave_id(),
  gsb.exportar_copia_cifrada(integer),
  gsb.exportar_copia_fotos_esperadas(),
  api.servidor_foto_para_copia(text),
  api.servidor_cifrar_para_copia(bytea)
  from public, anon, authenticated, service_role;

-- gsb_copias: SOLO las tres funciones de exportación (texto cifrado, recuentos y huellas).
grant execute on function
  gsb.copias_clave_id(),
  gsb.exportar_copia_cifrada(integer),
  gsb.exportar_copia_fotos_esperadas()
  to gsb_copias;

grant execute on function
  api.servidor_foto_para_copia(text),
  api.servidor_cifrar_para_copia(bytea)
  to service_role;
