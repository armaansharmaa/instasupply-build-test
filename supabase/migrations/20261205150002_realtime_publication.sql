do $$
declare
  table_name text;
begin
  foreach table_name in array array['orders','deliveries','driver_locations'] loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables p
      where p.pubname='supabase_realtime' and p.schemaname='public' and p.tablename=table_name
    ) then
      execute pg_catalog.format(
        'alter publication supabase_realtime add table public.%I',table_name
      );
    end if;
  end loop;
end $$;
