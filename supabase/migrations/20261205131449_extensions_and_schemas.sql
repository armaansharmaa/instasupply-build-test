-- Extensions first, so the default-privilege changes below don't apply to their functions.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- New functions are not executable by anyone until a migration grants it explicitly.
-- The per-schema rule can't remove Postgres' global "PUBLIC can execute" default, hence both.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
