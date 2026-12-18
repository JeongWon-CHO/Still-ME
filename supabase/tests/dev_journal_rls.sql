-- Run against a local Supabase database after applying all migrations.
begin;
insert into auth.users (id) values
  ('f00d0000-0000-4000-8000-000000000001'),
  ('f00d0000-0000-4000-8000-000000000002');

set local role authenticated;
set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000001';
insert into public.journal_entries (user_id, entry_date, body)
values (auth.uid(), '2099-01-01', 'production');
insert into dev.journal_entries (user_id, entry_date, body)
values (auth.uid(), '2099-01-01', 'development');
insert into storage.objects (bucket_id, name)
values ('journal-photos', auth.uid()::text || '/dev/2099-01-01/f00d0000-0000-4000-8000-000000000003.jpg');

do $$
begin
  if (select body from public.journal_entries where user_id = auth.uid()) is distinct from 'production'
    or (select body from dev.journal_entries where user_id = auth.uid()) is distinct from 'development'
  then raise exception 'Journal schemas are not independent'; end if;
end;
$$;

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000002';
do $$
declare
  other_id constant uuid := 'f00d0000-0000-4000-8000-000000000001';
begin
  if exists (select 1 from dev.journal_entries where user_id = other_id)
    or exists (select 1 from storage.objects where bucket_id = 'journal-photos' and name like other_id::text || '/dev/%')
  then raise exception 'Another account can read development data'; end if;

  delete from dev.journal_entries where user_id = other_id;
  if found then raise exception 'Another account can delete development data'; end if;
end;
$$;

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000001';

-- Test both directions from the same pair of rows.
savepoint both_entries;
do $$
begin
  delete from dev.journal_entries
    where user_id = auth.uid() and entry_date = date '2099-01-01';
  if not found then raise exception 'dev delete failed'; end if;
  if exists (select 1 from dev.journal_entries where user_id = auth.uid())
    or (select body from public.journal_entries where user_id = auth.uid() and entry_date = date '2099-01-01') is distinct from 'production'
  then raise exception 'dev delete did not preserve public'; end if;
end;
$$;

rollback to savepoint both_entries;
do $$
begin
  delete from public.journal_entries
    where user_id = auth.uid() and entry_date = date '2099-01-01';
  if not found then raise exception 'public delete failed'; end if;
  if exists (select 1 from public.journal_entries where user_id = auth.uid())
    or (select body from dev.journal_entries where user_id = auth.uid() and entry_date = date '2099-01-01') is distinct from 'development'
  then raise exception 'public delete did not preserve dev'; end if;
end;
$$;

rollback;
