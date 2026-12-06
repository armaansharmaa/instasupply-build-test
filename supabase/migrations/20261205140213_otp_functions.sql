-- Creates a rate-limited OTP challenge; service_role only.
create function public.srv_create_otp_challenge(
  p_user uuid, p_session uuid, p_phone text, p_purpose text
)
returns private.otp_challenges
language plpgsql security definer set search_path = '' as $$
declare
  result private.otp_challenges;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 938));
  if (
    select count(*) from private.otp_challenges
    where user_id = p_user and created_at > now() - interval '15 minutes'
  ) >= 5 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;
  insert into private.otp_challenges (user_id, session_id, phone, purpose)
  values (p_user, p_session, p_phone, p_purpose) returning * into result;
  return result;
end;
$$;

-- Starts an OTP attempt after validating its challenge; service_role only.
create function public.srv_begin_otp_attempt(p_challenge uuid, p_session uuid, p_user uuid)
returns table(attempts_left integer, phone text, purpose text)
language plpgsql security definer set search_path = '' as $$
declare
  challenge private.otp_challenges;
begin
  select * into challenge from private.otp_challenges c
  where c.id = p_challenge and c.session_id = p_session and c.user_id = p_user for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'challenge_not_found';
  end if;
  if challenge.consumed_at is not null then
    raise exception using errcode = 'P0001', message = 'challenge_consumed';
  end if;
  if challenge.expires_at <= now() then
    raise exception using errcode = 'P0001', message = 'challenge_expired';
  end if;
  if challenge.attempts >= 5 then
    raise exception using errcode = 'P0001', message = 'too_many_attempts';
  end if;
  update private.otp_challenges c set attempts = c.attempts + 1 where c.id = challenge.id;
  return query select 4 - challenge.attempts, challenge.phone, challenge.purpose;
end;
$$;

-- Consumes an OTP challenge and verifies its session; service_role only.
create function public.srv_complete_otp_challenge(p_challenge uuid, p_session uuid)
returns public.user_role
language plpgsql security definer set search_path = '' as $$
declare
  challenge private.otp_challenges;
  result public.user_role;
begin
  update private.otp_challenges c set consumed_at = now()
  where c.id = p_challenge and c.session_id = p_session and c.consumed_at is null
    and c.expires_at > now()
  returning * into challenge;
  if not found then
    raise exception using errcode = 'P0001', message = 'challenge_not_found';
  end if;
  insert into private.verified_sessions (session_id, user_id)
  values (challenge.session_id, challenge.user_id)
  on conflict (session_id) do nothing;
  select p.role into strict result from public.profiles p where p.id = challenge.user_id;
  return result;
end;
$$;
revoke execute on function
  public.srv_create_otp_challenge(uuid,uuid,text,text),
  public.srv_begin_otp_attempt(uuid,uuid,uuid),
  public.srv_complete_otp_challenge(uuid,uuid)
from public, anon, authenticated;
grant execute on function
  public.srv_create_otp_challenge(uuid,uuid,text,text),
  public.srv_begin_otp_attempt(uuid,uuid,uuid),
  public.srv_complete_otp_challenge(uuid,uuid)
to service_role;

-- Resets a test-account password with transactional authorization; service_role only.
create function public.srv_reset_test_user_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.length(p_password) < 14 or not exists (
    select 1 from auth.users where id = p_user and email in (
      'customer1@instasupply.test', 'customer2@instasupply.test',
      'driver1@instasupply.test', 'driver2@instasupply.test'
    )
  ) then
    raise exception using errcode = 'P0001', message = 'invalid_test_account';
  end if;
  insert into private.credential_change_grants (user_id, expires_at)
  values (p_user, now() + interval '1 minute')
  on conflict (user_id) do update set expires_at = excluded.expires_at;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf'))
  where id = p_user;
  delete from private.credential_change_grants where user_id = p_user;
  delete from auth.sessions where user_id = p_user;
end;
$$;
revoke execute on function public.srv_reset_test_user_password(uuid,text)
from public, anon, authenticated;
grant execute on function public.srv_reset_test_user_password(uuid,text) to service_role;
