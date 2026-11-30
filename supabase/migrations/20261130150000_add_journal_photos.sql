create function public.valid_journal_photos(photos jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(photos) is distinct from 'array' then false
    when jsonb_array_length(photos) > 3 then false
    else (
      select count(*) = count(distinct photo->>'id')
        and coalesce(bool_and(
          jsonb_typeof(photo) = 'object'
          and coalesce(photo->>'id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and jsonb_typeof(photo->'width') is not distinct from 'number'
          and jsonb_typeof(photo->'height') is not distinct from 'number'
          and coalesce(photo->>'width', '') ~ '^[1-9][0-9]{0,3}$'
          and coalesce(photo->>'height', '') ~ '^[1-9][0-9]{0,3}$'
        ), true)
      from jsonb_array_elements(photos) as photo
    )
  end;
$$;

alter table public.journal_entries
  add column photos jsonb not null default '[]'::jsonb
    check (public.valid_journal_photos(photos));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('journal-photos', 'journal-photos', false, 819200, array['image/jpeg']);

create policy journal_photos_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id = 'journal-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and name ~ '^[^/]+/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  );

create policy journal_photos_select_own on storage.objects
  for select to authenticated using (
    bucket_id = 'journal-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy journal_photos_delete_own on storage.objects
  for delete to authenticated using (
    bucket_id = 'journal-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
