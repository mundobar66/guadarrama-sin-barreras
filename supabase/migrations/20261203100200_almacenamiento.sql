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
