create table public.journal_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_date date not null,
  body text not null check (body ~ '[^[:space:]]'),
  updated_at timestamptz not null default now(),
  primary key (user_id, entry_date)
);

create function public.set_journal_entry_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger set_journal_entry_updated_at
before insert or update on public.journal_entries
for each row execute function public.set_journal_entry_updated_at();

alter table public.journal_entries enable row level security;

revoke all on public.journal_entries from public, anon, authenticated;
grant select, insert, update, delete on public.journal_entries to authenticated;

create policy journal_entries_select_own on public.journal_entries
  for select to authenticated using ((select auth.uid()) = user_id);

create policy journal_entries_insert_own on public.journal_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy journal_entries_update_own on public.journal_entries
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy journal_entries_delete_own on public.journal_entries
  for delete to authenticated using ((select auth.uid()) = user_id);
