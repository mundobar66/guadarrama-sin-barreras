-- BLOQUE 7 de 11 · Migración 3 (20261203100200_almacenamiento.sql), parte 1 de 1
begin;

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

commit;
select 'Bloque 7 de 11 aplicado correctamente' as resultado;
