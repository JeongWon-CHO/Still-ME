-- Metadata only. A missing table fails the regclass cast.
with targets as (
  select oid, relrowsecurity, relforcerowsecurity
  from pg_class
  where oid in ('public.journal_entries'::regclass, 'dev.journal_entries'::regclass)
), definitions as (
  select oid, 'rls' as kind, jsonb_build_array(relrowsecurity, relforcerowsecurity) as spec
  from targets
  union all
  select t.oid, 'column', jsonb_build_array(a.attname, a.atttypid, a.atttypmod,
    a.attnotnull, a.attidentity, a.attgenerated, a.attcollation,
    pg_get_expr(d.adbin, d.adrelid))
  from targets t join pg_attribute a on a.attrelid = t.oid
  left join pg_attrdef d on d.adrelid = t.oid and d.adnum = a.attnum
  where a.attnum > 0 and not a.attisdropped
  union all
  select t.oid, 'constraint', to_jsonb(pg_get_constraintdef(c.oid))
  from targets t join pg_constraint c on c.conrelid = t.oid
  union all
  select t.oid, 'index', jsonb_build_array(i.indisunique, i.indisvalid,
    split_part(pg_get_indexdef(i.indexrelid), ' USING ', 2))
  from targets t join pg_index i on i.indrelid = t.oid
  union all
  select t.oid, 'trigger', jsonb_build_array(g.tgenabled,
    regexp_replace(pg_get_triggerdef(g.oid), ' ON (public|dev)[.]journal_entries ', ' ON journal_entries '))
  from targets t join pg_trigger g on g.tgrelid = t.oid
  where not g.tgisinternal
  union all
  select t.oid, 'policy', jsonb_build_array(p.polname, p.polcmd, p.polpermissive,
    p.polroles, pg_get_expr(p.polqual, t.oid), pg_get_expr(p.polwithcheck, t.oid))
  from targets t join pg_policy p on p.polrelid = t.oid
  union all
  select t.oid, 'privilege', jsonb_build_array(r, op, has_table_privilege(r, t.oid, op))
  from targets t cross join unnest(array['authenticated','anon']) r
  cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) op
  union all
  select t.oid, 'past entries RPC', jsonb_build_array(
    p.prosecdef, p.provolatile, p.proconfig, pg_get_function_result(p.oid),
    replace(p.prosrc, n.nspname || '.journal_entries', 'journal_entries'),
    has_function_privilege('authenticated', p.oid, 'execute'),
    has_function_privilege('anon', p.oid, 'execute'))
  from targets t join pg_class c on c.oid = t.oid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = (n.nspname || '.past_journal_entries(date,text,date,integer)')::regprocedure
), mismatches as (
  select kind, spec from definitions
  group by kind, spec
  having count(*) filter (where oid = 'public.journal_entries'::regclass)
      <> count(*) filter (where oid = 'dev.journal_entries'::regclass)
)
select distinct kind as mismatch from mismatches order by kind;
