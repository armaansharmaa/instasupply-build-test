-- Invokes payment reconciliation with Vault credentials; internal calls only.
create function private.kick_reconcile() returns void
language plpgsql security definer set search_path = '' as $$
declare
  project_url text;
  secret text;
begin
  select decrypted_secret into project_url from vault.decrypted_secrets
  where name = 'project_url' limit 1;
  select decrypted_secret into secret from vault.decrypted_secrets
  where name = 'internal_function_secret' limit 1;
  if project_url is not null and secret is not null then
    perform net.http_post(
      url := pg_catalog.rtrim(project_url,'/') || '/functions/v1/reconcile',
      headers := pg_catalog.jsonb_build_object('Content-Type','application/json',
        'x-internal-secret',secret),
      body := '{}'::jsonb
    );
  end if;
end $$;
revoke all on function private.kick_reconcile() from public, anon, authenticated;
select cron.schedule('reconcile-payments', '*/5 * * * *', 'select private.kick_reconcile()');
