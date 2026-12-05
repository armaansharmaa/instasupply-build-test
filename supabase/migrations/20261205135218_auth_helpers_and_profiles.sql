create function private.is_session_verified() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.verified_sessions v
    join auth.sessions s on s.id = v.session_id
    where v.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and v.user_id = auth.uid()
      and s.user_id = auth.uid()
      and (s.not_after is null or s.not_after > now())
  );
$$;
create function private.current_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid();
$$;
grant usage on schema private to authenticated;
grant execute on function private.is_session_verified(), private.current_role() to authenticated;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, full_name, phone)
  values (new.id, 'customer', left(coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), 'Customer'), 80), new.phone);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.sync_profile_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set phone = new.phone where id = new.id;
  return new;
end;
$$;
create trigger on_auth_user_phone_updated after update of phone, phone_confirmed_at on auth.users
  for each row execute function private.sync_profile_phone();

create function public.session_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'role', p.role,
    'phone_confirmed', u.phone_confirmed_at is not null,
    'verified', private.is_session_verified()
  )
  from auth.users u join public.profiles p on p.id = u.id
  where u.id = auth.uid();
$$;
revoke all on function public.session_status() from public, anon, authenticated;
grant execute on function public.session_status() to authenticated;
