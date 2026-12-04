-- BLOQUE 5 de 11 · Migración 2 (20261203100100_incidencias.sql), parte 3 de 4
begin;

create trigger historial_encadenar before insert on gsb.historial_estados
  for each row execute function gsb.encadenar_historial();

create trigger historial_solo_insercion before update or delete on gsb.historial_estados
  for each row execute function gsb.impedir_modificacion();

create trigger historial_sin_truncate before truncate on gsb.historial_estados
  for each statement execute function gsb.impedir_modificacion();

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

create table gsb.intentos_seguimiento (
  id bigint generated always as identity primary key,
  clave_cliente bytea not null,
  creado_en timestamptz not null default now()
);

alter table gsb.intentos_seguimiento enable row level security;

create index intentos_cliente_fecha on gsb.intentos_seguimiento (clave_cliente, creado_en);

create index intentos_fecha on gsb.intentos_seguimiento (creado_en);

commit;
select 'Bloque 5 de 11 aplicado correctamente' as resultado;
