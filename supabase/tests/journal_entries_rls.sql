-- Run as the database owner. Fixtures and changes are rolled back.
begin;

insert into auth.users (id) values
  ('f00d0000-0000-4000-8000-000000000001'),
  ('f00d0000-0000-4000-8000-000000000002');

set local role authenticated;
set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000001';

insert into public.journal_entries (user_id, entry_date, body)
values (auth.uid(), date '2026-11-30', 'first draft');

insert into public.journal_entries (user_id, entry_date, body)
values (auth.uid(), date '2026-11-30', 'saved entry')
on conflict (user_id, entry_date) do update set body = excluded.body;

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000002';

do $$
declare
  other_user constant uuid := 'f00d0000-0000-4000-8000-000000000001';
begin
  if exists (select 1 from public.journal_entries where user_id = other_user) then
    raise exception 'Another account can read the entry';
  end if;

  update public.journal_entries set body = 'changed' where user_id = other_user;
  if found then raise exception 'Another account can update the entry'; end if;

  delete from public.journal_entries where user_id = other_user;
  if found then raise exception 'Another account can delete the entry'; end if;

  begin
    insert into public.journal_entries (user_id, entry_date, body)
    values (other_user, date '2026-12-01', 'wrong owner');
    raise exception 'Another account can insert on behalf of the owner';
  exception when insufficient_privilege then
    null;
  end;

  insert into public.journal_entries (user_id, entry_date, body)
  values (auth.uid(), date '2026-11-30', 'second account');

  begin
    update public.journal_entries set user_id = other_user where user_id = auth.uid();
    raise exception 'An account can reassign ownership';
  exception when insufficient_privilege then
    null;
  end;

  delete from public.journal_entries where user_id = auth.uid();
  if not found then raise exception 'The owner cannot delete the entry'; end if;
end;
$$;

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000001';

do $$
begin
  if (select body from public.journal_entries where entry_date = date '2026-11-30')
     is distinct from 'saved entry' then
    raise exception 'The owner cannot read the original saved entry';
  end if;
end;
$$;

set local role anon;
set local request.jwt.claim.sub = '';

do $$
begin
  begin
    perform 1 from public.journal_entries;
    raise exception 'Anonymous users have table access';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
