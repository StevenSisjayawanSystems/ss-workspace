-- Profile pictures, photographed in the browser from the 3D wizard (apps/web/src/portrait).
-- One file per look, named after its colours, so everyone with the same look shares a picture.
-- Anyone may look at them; signed-in members may add one that is missing but never replace one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portraits', 'portraits', true, 262144, array['image/webp'])
on conflict (id) do nothing;

create policy "Members add missing portraits"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'portraits' and name ~ '^v[0-9]+/[0-9a-f]{6}-[0-9a-f]{6}-[0-9a-f]{6}\.webp$');
