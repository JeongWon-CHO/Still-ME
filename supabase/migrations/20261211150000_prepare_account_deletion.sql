create schema if not exists private;

create table private.account_deletions (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create function private.can_write_account_records()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
begin
  -- Serialize writes with the start of deletion, including uploads already in flight.
  perform 1 from auth.users where id = account_id for key share;
  if not found then
    return false;
  end if;

  return not exists (
    select 1 from private.account_deletions where user_id = account_id
  );
end;
$$;

revoke all on function private.can_write_account_records() from public, anon, authenticated;
grant execute on function private.can_write_account_records() to authenticated;

create policy journal_entries_active_account_insert on public.journal_entries
  as restrictive for insert to authenticated
  with check ((select private.can_write_account_records()));

create policy journal_entries_active_account_update on public.journal_entries
  as restrictive for update to authenticated
  using ((select private.can_write_account_records()))
  with check ((select private.can_write_account_records()));

create policy journal_photos_active_account_insert on storage.objects
  as restrictive for insert to authenticated
  with check (bucket_id <> 'journal-photos' or (select private.can_write_account_records()));

create function public.begin_account_deletion(account_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from auth.users where id = account_id for update;
  if not found then
    return false;
  end if;

  insert into private.account_deletions (user_id)
  values (account_id) on conflict do nothing;
  return true;
end;
$$;

create function public.account_deletion_photo_paths(account_id uuid)
returns table (path text)
language sql
security definer
set search_path = ''
as $$
  select objects.name from storage.objects
  where objects.bucket_id = 'journal-photos'
    and objects.name like account_id::text || '/%'
    and exists (select 1 from private.account_deletions where user_id = account_id)
  order by objects.name
  limit 100;
$$;

revoke all on function public.begin_account_deletion(uuid) from public, anon, authenticated;
revoke all on function public.account_deletion_photo_paths(uuid) from public, anon, authenticated;
grant execute on function public.begin_account_deletion(uuid) to service_role;
grant execute on function public.account_deletion_photo_paths(uuid) to service_role;
