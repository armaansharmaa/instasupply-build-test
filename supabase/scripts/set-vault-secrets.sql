-- Replace the placeholders manually; never commit real secrets.
-- For the local Docker stack PROJECT_URL is http://host.docker.internal:54321.
-- INTERNAL_FUNCTION_SECRET must match supabase/functions/.env.
do $$
declare
  project_url text := '<PROJECT_URL>';
  internal_secret text := '<INTERNAL_FUNCTION_SECRET>';
  id uuid;
begin
  if left(project_url,1) = '<' or left(internal_secret,1) = '<' then
    raise exception 'Replace both Vault placeholders before running';
  end if;
  select s.id into id from vault.secrets s where s.name='project_url' limit 1;
  if id is null then perform vault.create_secret(project_url, 'project_url');
  else perform vault.update_secret(id, project_url); end if;
  select s.id into id from vault.secrets s where s.name='internal_function_secret' limit 1;
  if id is null then perform vault.create_secret(internal_secret, 'internal_function_secret');
  else perform vault.update_secret(id, internal_secret); end if;
end $$;
