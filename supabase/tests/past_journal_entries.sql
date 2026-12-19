-- Local only. Compare both RPCs with the original client filters across 40 years.
begin;
insert into auth.users (id) values
  ('f00d0000-0000-4000-8000-000000000011'),
  ('f00d0000-0000-4000-8000-000000000012');
do $$
declare
  rpc regprocedure;
begin
  foreach rpc in array array[
    'public.past_journal_entries(date,text,date,integer)'::regprocedure,
    'dev.past_journal_entries(date,text,date,integer)'::regprocedure
  ] loop
    if has_function_privilege('anon', rpc, 'execute')
      or not has_function_privilege('authenticated', rpc, 'execute')
      or (select prosecdef from pg_proc where oid = rpc)
    then raise exception 'Unexpected RPC privileges: %', rpc; end if;
  end loop;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000011';

do $$
declare
  s text;
  anchor date;
  mode text;
  expected date[];
  page date[];
  cursor_date date;
begin
  foreach s in array array['public', 'dev'] loop
    execute format('insert into %I.journal_entries(user_id, entry_date, body)
      select auth.uid(), date ''1984-01-01'' + n, $1
      from generate_series(0, 15000) n where n %% 11 <> 0', s) using s;
    foreach anchor in array array[date '2024-02-29', date '2024-03-31', date '2024-01-01'] loop
      foreach mode in array array['week','month','year'] loop
        execute format('select array_agg(entry_date order by entry_date desc)
          from %I.journal_entries where entry_date < $1 and case $2
            when ''week'' then ($1 - entry_date) %% 7 = 0
            when ''month'' then right(entry_date::text, 2) = right($1::text, 2)
            when ''year'' then right(entry_date::text, 5) = right($1::text, 5)
          end', s) into expected using anchor, mode;
        cursor_date := null;
        for i in 1..3 loop
          execute format('select array_agg(entry_date) from %I.past_journal_entries($1,$2,$3,21) where body = $4', s)
            into page using anchor, mode, cursor_date, s;
          if page is distinct from expected[20*(i-1)+1:20*i+1] then
            raise exception 'Unexpected page % for % % %', i, s, anchor, mode;
          end if;
          exit when cardinality(page) <= 20;
          cursor_date := page[20];
        end loop;
      end loop;
    end loop;
  end loop;
end;
$$;

set local request.jwt.claim.sub = 'f00d0000-0000-4000-8000-000000000012';
do $$
begin
  if exists (select from public.past_journal_entries('2024-03-31','month',null,21))
    or exists (select from dev.past_journal_entries('2024-03-31','week',null,21))
  then raise exception 'Another account can read past entries'; end if;
end;
$$;
rollback;
