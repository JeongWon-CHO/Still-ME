create schema dev;
revoke all on schema dev from public, anon;
grant usage on schema dev to authenticated;

create table dev.journal_entries (
  like public.journal_entries including defaults including constraints including indexes,
  foreign key (user_id) references auth.users(id) on delete cascade
);

create trigger set_journal_entry_updated_at
before insert or update on dev.journal_entries
for each row execute function public.set_journal_entry_updated_at();

alter table dev.journal_entries enable row level security;

revoke all on dev.journal_entries from public, anon, authenticated;
grant select, insert, update, delete on dev.journal_entries to authenticated;

create policy journal_entries_select_own on dev.journal_entries
  for select to authenticated using ((select auth.uid()) = user_id);

create policy journal_entries_insert_own on dev.journal_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy journal_entries_update_own on dev.journal_entries
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy journal_entries_delete_own on dev.journal_entries
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy journal_entries_active_account_insert on dev.journal_entries
  as restrictive for insert to authenticated
  with check ((select private.can_write_account_records()));

create policy journal_entries_active_account_update on dev.journal_entries
  as restrictive for update to authenticated
  using ((select private.can_write_account_records()))
  with check ((select private.can_write_account_records()));

-- Existing read, delete and account cleanup rules cover the entire user folder.
create policy journal_photos_dev_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id = 'journal-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and name ~ '^[^/]+/dev/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  );
