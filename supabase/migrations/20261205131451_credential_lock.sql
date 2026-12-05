create table private.credential_change_grants (
  user_id uuid primary key references auth.users on delete cascade,
  expires_at timestamptz not null
);

create or replace function private.lock_credentials() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.phone_confirmed_at is not null and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email          is distinct from old.email
    or new.email_change   is distinct from old.email_change
    or new.phone          is distinct from old.phone
    or new.phone_change   is distinct from old.phone_change) then
    if not exists (select 1 from private.credential_change_grants g
                   where g.user_id = old.id and g.expires_at > now()) then
      raise exception 'credential_change_requires_verified_session' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger lock_credentials before update on auth.users
  for each row execute function private.lock_credentials();
