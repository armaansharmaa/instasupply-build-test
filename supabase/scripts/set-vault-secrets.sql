-- Run once manually in the local SQL editor or psql after replacing these placeholders.
-- Never commit actual URLs or secrets. Use the same internal secret as the Edge Function.
select vault.create_secret('<PROJECT_URL>', 'project_url');
select vault.create_secret('<INTERNAL_FUNCTION_SECRET>', 'internal_function_secret');
