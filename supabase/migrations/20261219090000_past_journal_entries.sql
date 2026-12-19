-- Keep the anchor fixed across pages. The exclusive cursor only moves the upper
-- bound of the existing (user_id, entry_date) primary key scan.
do $migration$
declare
  s text;
begin
  foreach s in array array['public', 'dev'] loop
    execute format($ddl$
      create function %1$I.past_journal_entries(
        p_date date, p_cycle text, p_before date, p_limit integer
      )
      returns table(entry_date date, body text, updated_at timestamptz, photos jsonb)
      language sql stable security invoker
      set search_path = ''
      as $fn$
        select j.entry_date, j.body, j.updated_at, j.photos
        from %1$I.journal_entries j
        where j.user_id = (select auth.uid())
          and j.entry_date < p_date
          and j.entry_date < coalesce(p_before, p_date)
          and case p_cycle
            when 'week' then extract(dow from j.entry_date) = extract(dow from p_date)
            when 'month' then extract(day from j.entry_date) = extract(day from p_date)
            when 'year' then extract(month from j.entry_date) = extract(month from p_date)
              and extract(day from j.entry_date) = extract(day from p_date)
            else false
          end
        order by j.entry_date desc
        limit least(100, greatest(0, p_limit))
      $fn$
    $ddl$, s);
    execute format('revoke all on function %I.past_journal_entries(date,text,date,integer) from public, anon', s);
    execute format('grant execute on function %I.past_journal_entries(date,text,date,integer) to authenticated', s);
  end loop;
end;
$migration$;
