begin;
select plan(3);
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not coalesce(p.proconfig, array[]::text[]) @> array['search_path=""']
), 'application security-definer functions use an empty search path');
select ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p')
    and (not c.relrowsecurity or not exists (select 1 from pg_policy p where p.polrelid=c.oid))
), 'every public table has RLS and a policy');
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'srv\_%' escape '\'
    and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))
), 'service RPCs cannot be executed by API users');
select * from finish();
rollback;
