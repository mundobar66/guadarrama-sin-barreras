-- BLOQUE 8 de 11 · Migración 4 (20261203100300_api.sql), parte 1 de 3
begin;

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

create or replace function api.mi_perfil()
returns table (rol text, mfa_verificado boolean)
language sql stable security definer set search_path = '' as $$
  select gsb.rol_actual()::text, gsb.mfa_verificado()
$$;

commit;
select 'Bloque 8 de 11 aplicado correctamente' as resultado;
