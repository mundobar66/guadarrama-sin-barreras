-- =============================================================================
-- GSB-148 · CONSISTENCIA ENTRE gsb.fotos Y STORAGE (antes de activar las copias) · SOLO LECTURA
-- proyecto gfijpxokvfbekuqxyjgm
--
-- Una única sentencia SELECT: no escribe ni bloquea. Muestra SOLO recuentos y tamaños (ninguna
-- ruta, ningún dato personal). SQL Editor → New query → pegar ESTE ARCHIVO COMPLETO → Run.
--
-- La copia cifrada (migración 20261208100000) debe contener exactamente los archivos que dice
-- gsb.copias_fotos_esperadas: el original en «fotos-cuarentena» de TODAS las fotos y la copia en
-- «fotos-publicas» de las APROBADAS. Esta consulta usa la misma definición (funciona antes y
-- después de aplicar 13) y la compara con lo que hay de verdad en Storage.
--
-- Última fila (99 · RESULTADO):
--   COHERENTE        ningún archivo esperado falta y ninguno supera 6 MiB: la copia puede completarse.
--   REVISAR          coherente, pero hay archivos en «fotos-publicas» que no son de una foto
--                    aprobada (posible exposición): NO activar las copias hasta aclararlo.
--   INCOHERENTE      falta algún archivo o alguno supera el límite: TODAS las copias se
--                    rechazarían. NO activar; copiar la tabla.
-- =============================================================================
with
esperadas as (
  select 'fotos-cuarentena'::text as bucket, f.ruta_cuarentena as ruta from gsb.fotos f
  union all
  select 'fotos-publicas'::text, f.ruta_publica from gsb.fotos f
  where f.estado_moderacion = 'aprobada' and f.ruta_publica is not null
),
objetos as (
  select o.bucket_id as bucket, o.name as ruta,
         (to_jsonb(o) -> 'metadata' ->> 'size')::bigint as bytes
  from storage.objects o
  where o.bucket_id in ('fotos-cuarentena', 'fotos-publicas')
),
cruce as (
  select e.bucket, e.ruta, o.bytes, o.ruta is not null as existe
  from esperadas e left join objetos o on o.bucket = e.bucket and o.ruta = e.ruta
),
r as (
  select
    (select coalesce(string_agg(x.estado || '=' || x.n, ', ' order by x.estado), 'ninguna')
       from (select estado_moderacion::text as estado, count(*) as n from gsb.fotos group by 1) x) as fotos,
    (select count(*) filter (where bucket = 'fotos-cuarentena') || ' / ' || count(*) filter (where bucket = 'fotos-publicas')
       from esperadas) as esperadas,
    (select count(*) from cruce where not existe) as faltan,
    (select count(*) from objetos o where o.bucket = 'fotos-cuarentena'
       and not exists (select 1 from esperadas e where e.bucket = o.bucket and e.ruta = o.ruta)) as sobran_cuarentena,
    (select count(*) from objetos o where o.bucket = 'fotos-publicas'
       and not exists (select 1 from esperadas e where e.bucket = o.bucket and e.ruta = o.ruta)) as sobran_publicas,
    (select count(*) from cruce where existe and bytes is null) as sin_tamano,
    (select coalesce(sum(bytes), 0) from cruce where existe) as total,
    (select coalesce(max(bytes), 0) from cruce where existe) as mayor
)
select v.orden, v.comprobacion, v.resultado
from r cross join lateral (values
  (1, 'Fotos en gsb.fotos por estado de moderación', fotos),
  (2, 'Archivos que la copia debe contener (cuarentena / públicas)', esperadas),
  (3, 'Archivos esperados que FALTAN en Storage (debe ser 0)', faltan::text),
  (4, 'Archivos en fotos-cuarentena sin foto en la base (no se copian)', sobran_cuarentena::text),
  (5, 'Archivos en fotos-publicas que NO son de una foto aprobada (debe ser 0)', sobran_publicas::text),
  (6, 'Tamaño total de los archivos esperados (MiB)', round(total / 1048576.0, 2)::text),
  (7, 'Archivo esperado más grande (MiB; límite de la copia: 6)', round(mayor / 1048576.0, 2)::text),
  (8, 'Archivos esperados sin tamaño conocido en Storage (informativo)', sin_tamano::text),
  (99, 'RESULTADO',
      case when faltan > 0 or mayor > 6 * 1048576 then 'INCOHERENTE'
           when sobran_publicas > 0 then 'REVISAR'
           else 'COHERENTE' end)
) as v (orden, comprobacion, resultado)
order by v.orden;
