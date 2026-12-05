-- =============================================================================
-- GSB-083 · P-37: fotos de una incidencia reabierta.
--
-- Problema: al pasar una incidencia a «rechazada» o «duplicada», el disparador
-- incidencias_cerrar_fotos (20261205100000) rechaza sus fotos pendientes y aprobadas. Si después
-- se reabre (rechazada → pendiente_revision), esas fotos seguían rechazadas y no se podían volver
-- a moderar (aprobar-foto solo trabaja con fotos «pendiente»).
--
-- Solución (sin modificar ninguna función, disparador ni política de 20261205100000 ni
-- gsb.validar_cambio_incidencia, cuyos cuerpos verifica el SQL manual 07 por MD5):
--   1. gsb.fotos_rechazo_cierre: marca, en tabla aparte (gsb.fotos no cambia de estructura), cada
--      foto rechazada AUTOMÁTICAMENTE por el cierre de su incidencia.
--   2. Disparador fotos_registrar_rechazo_cierre: crea la marca cuando la foto se rechaza desde
--      otro disparador (pg_trigger_depth() > 1), con la incidencia ya rechazada/duplicada y el
--      motivo exacto que genera gsb.cerrar_fotos_incidencia. Un rechazo con api.moderar_foto
--      (moderación manual, profundidad 1) nunca se marca.
--   3. Disparador incidencias_reabrir_fotos: al reabrir, cada foto marcada vuelve a «pendiente»
--      (sin motivo, moderación, ruta pública ni procesado, para que aprobar-foto pueda copiarla
--      de nuevo) solo si:
--        · sigue rechazada con el mismo motivo y fecha de moderación que dejó el cierre (nadie la
--          ha vuelto a moderar después);
--        · su archivo sigue en el bucket «fotos-cuarentena»;
--        · no queda una copia en «fotos-publicas» con su ruta pública (si quedara, la copia de
--          aprobar-foto fallaría y el archivo dejaría de poder retirarse desde el panel).
--      Cada foto restaurada o descartada queda en gsb.auditoria.
--   4. Marcas de rechazos anteriores a esta migración (cierre o «Regularización P-34»), solo si
--      la foto no tiene como última decisión manual (auditoría moderar_foto) un rechazo.
--
-- Idempotente (se puede ejecutar dos veces). No cambia roles, miembros ni MFA.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Marcas de rechazo automático por cierre
-- -----------------------------------------------------------------------------
create table if not exists gsb.fotos_rechazo_cierre (
  foto_id uuid primary key references gsb.fotos (id) on delete cascade,
  incidencia_id uuid not null references gsb.incidencias (id),
  estado_previo gsb.estado_moderacion,           -- null en las marcas de casos anteriores
  motivo_rechazo text not null,
  moderada_en timestamptz not null,
  origen text not null check (origen in ('cierre', 'anterior')),
  registrada_en timestamptz not null default now()
);
alter table gsb.fotos_rechazo_cierre enable row level security;
create index if not exists fotos_rechazo_cierre_incidencia on gsb.fotos_rechazo_cierre (incidencia_id);
revoke all on gsb.fotos_rechazo_cierre from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Registro del rechazo automático
-- -----------------------------------------------------------------------------
create or replace function gsb.registrar_rechazo_cierre_foto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_estado gsb.estado_incidencia;
begin
  -- Solo los rechazos hechos desde un disparador (gsb.cerrar_fotos_incidencia); nunca los de
  -- api.moderar_foto, que se ejecutan a profundidad 1.
  if pg_trigger_depth() < 2 then
    return null;
  end if;
  select i.estado into v_estado from gsb.incidencias i where i.id = new.incidencia_id;
  if v_estado is null or v_estado not in ('rechazada', 'duplicada')
     or new.moderada_en is null
     or not starts_with(coalesce(new.motivo_rechazo, ''), 'Incidencia ' || v_estado::text || ': ') then
    return null;
  end if;

  insert into gsb.fotos_rechazo_cierre
    (foto_id, incidencia_id, estado_previo, motivo_rechazo, moderada_en, origen)
  values (new.id, new.incidencia_id, old.estado_moderacion, new.motivo_rechazo, new.moderada_en, 'cierre')
  on conflict (foto_id) do update set
    incidencia_id = excluded.incidencia_id,
    estado_previo = excluded.estado_previo,
    motivo_rechazo = excluded.motivo_rechazo,
    moderada_en = excluded.moderada_en,
    origen = excluded.origen,
    registrada_en = now();
  return null;
end
$$;

drop trigger if exists fotos_registrar_rechazo_cierre on gsb.fotos;
create trigger fotos_registrar_rechazo_cierre after update of estado_moderacion on gsb.fotos
  for each row
  when (old.estado_moderacion in ('pendiente', 'aprobada') and new.estado_moderacion = 'rechazada')
  execute function gsb.registrar_rechazo_cierre_foto();

-- -----------------------------------------------------------------------------
-- 3. Restauración al reabrir
-- -----------------------------------------------------------------------------
create or replace function gsb.reabrir_fotos_incidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_descarte text;
begin
  for r in
    select m.foto_id, m.estado_previo, m.motivo_rechazo as motivo_marca, m.moderada_en as moderada_marca,
           f.estado_moderacion, f.motivo_rechazo, f.moderada_en, f.ruta_cuarentena, f.ruta_publica
    from gsb.fotos_rechazo_cierre m
    join gsb.fotos f on f.id = m.foto_id and f.incidencia_id = new.id
    where m.incidencia_id = new.id
    order by f.subida_en, f.id
    for update of f
  loop
    v_descarte := case
      when r.estado_moderacion <> 'rechazada'
        or r.motivo_rechazo is distinct from r.motivo_marca
        or r.moderada_en is distinct from r.moderada_marca then 'moderada_despues_del_cierre'
      when not exists (select 1 from storage.objects o
                       where o.bucket_id = 'fotos-cuarentena' and o.name = r.ruta_cuarentena)
        then 'sin_archivo_en_cuarentena'
      when r.ruta_publica is not null
        and exists (select 1 from storage.objects o
                    where o.bucket_id = 'fotos-publicas' and o.name = r.ruta_publica)
        then 'copia_publica_sin_retirar'
    end;

    if v_descarte is null then
      update gsb.fotos set
        estado_moderacion = 'pendiente',
        motivo_rechazo = null,
        moderada_por = null,
        moderada_en = null,
        ruta_publica = null,
        procesada_en = null
      where id = r.foto_id;
      delete from gsb.fotos_rechazo_cierre where foto_id = r.foto_id;
      perform gsb.auditar('restaurar_foto_reapertura', 'foto', r.foto_id::text,
        jsonb_build_object('incidencia', new.id, 'estado_incidencia_anterior', old.estado,
                           'estado_previo', r.estado_previo, 'motivo_rechazo', r.motivo_rechazo,
                           'ruta_publica_anterior', r.ruta_publica));
    else
      -- Con una copia pública aún sin retirar se conserva la marca: una reapertura posterior,
      -- ya retirada la copia, podrá restaurarla. En los demás casos la marca deja de servir.
      if v_descarte <> 'copia_publica_sin_retirar' then
        delete from gsb.fotos_rechazo_cierre where foto_id = r.foto_id;
      end if;
      perform gsb.auditar('foto_no_restaurada_reapertura', 'foto', r.foto_id::text,
        jsonb_build_object('incidencia', new.id, 'motivo', v_descarte));
    end if;
  end loop;
  return null;
end
$$;

drop trigger if exists incidencias_reabrir_fotos on gsb.incidencias;
create trigger incidencias_reabrir_fotos after update of estado on gsb.incidencias
  for each row
  when (old.estado in ('rechazada', 'duplicada') and new.estado = 'pendiente_revision')
  execute function gsb.reabrir_fotos_incidencia();

-- -----------------------------------------------------------------------------
-- 4. Rechazos automáticos anteriores a esta migración
-- -----------------------------------------------------------------------------
with marcadas as (
  insert into gsb.fotos_rechazo_cierre
    (foto_id, incidencia_id, estado_previo, motivo_rechazo, moderada_en, origen)
  select f.id, f.incidencia_id, null, f.motivo_rechazo, f.moderada_en, 'anterior'
  from gsb.fotos f
  join gsb.incidencias i on i.id = f.incidencia_id
  where f.estado_moderacion = 'rechazada'
    and f.moderada_en is not null
    and i.estado in ('rechazada', 'duplicada')
    and (starts_with(f.motivo_rechazo, 'Incidencia ' || i.estado::text || ': ')
         or starts_with(f.motivo_rechazo, 'Regularización P-34: '))
    -- La última decisión manual sobre la foto (si la hay) no puede ser un rechazo.
    and coalesce((select a.detalles ->> 'decision' from gsb.auditoria a
                  where a.accion = 'moderar_foto' and a.entidad = 'foto' and a.entidad_id = f.id::text
                  order by a.id desc limit 1), '') <> 'rechazada'
  on conflict (foto_id) do nothing
  returning foto_id, incidencia_id, motivo_rechazo
)
insert into gsb.auditoria (usuario_id, rol_en_el_momento, accion, entidad, entidad_id, detalles)
select null, null, 'marcar_rechazo_cierre_anterior', 'foto', m.foto_id::text,
       jsonb_build_object('incidencia', m.incidencia_id, 'motivo_rechazo', m.motivo_rechazo)
from marcadas m;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke all on function gsb.registrar_rechazo_cierre_foto() from public, anon, authenticated;
revoke all on function gsb.reabrir_fotos_incidencia() from public, anon, authenticated;
