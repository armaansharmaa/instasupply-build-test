begin;
select no_plan();
insert into auth.users (id, email, raw_user_meta_data) values ('10000000-0000-0000-0000-000000000001', 'otp-test@example.test', '{}');
select ok(not has_function_privilege('anon', 'public.srv_create_otp_challenge(uuid,uuid,text,text)', 'execute'), 'anon cannot create challenges');
select ok(not has_function_privilege('authenticated', 'public.srv_create_otp_challenge(uuid,uuid,text,text)', 'execute'), 'authenticated cannot create challenges');
select ok(not has_function_privilege('anon', 'public.srv_begin_otp_attempt(uuid,uuid,uuid)', 'execute'), 'anon cannot begin attempts');
select ok(not has_function_privilege('authenticated', 'public.srv_begin_otp_attempt(uuid,uuid,uuid)', 'execute'), 'authenticated cannot begin attempts');
select ok(not has_function_privilege('anon', 'public.srv_complete_otp_challenge(uuid,uuid)', 'execute'), 'anon cannot complete challenges');
select ok(not has_function_privilege('authenticated', 'public.srv_complete_otp_challenge(uuid,uuid)', 'execute'), 'authenticated cannot complete challenges');
select ok(has_function_privilege('service_role', 'public.srv_complete_otp_challenge(uuid,uuid)', 'execute'), 'service role can complete');
create temporary table c as select (public.srv_create_otp_challenge('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '+15555550101', 'login')).id;
select throws_ok(format('select * from public.srv_begin_otp_attempt(%L,%L,%L)', id, '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'), 'P0001', 'challenge_not_found', 'wrong session rejected') from c;
select throws_ok(format('select * from public.srv_begin_otp_attempt(%L,%L,%L)', id, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002'), 'P0001', 'challenge_not_found', 'wrong user rejected') from c;
select is((select attempts_left from public.srv_begin_otp_attempt(id, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001')), 4, 'first attempt leaves four') from c;
select is((select attempts_left from public.srv_begin_otp_attempt(id, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001')), 3, 'second attempt leaves three') from c;
select is((select attempts from private.otp_challenges where id = c.id), 2, 'attempts persisted') from c;
select throws_ok(format('select public.srv_complete_otp_challenge(%L,%L)', id, '20000000-0000-0000-0000-000000000002'), 'P0001', 'challenge_not_found', 'wrong session cannot complete') from c;
select is(public.srv_complete_otp_challenge(id, '20000000-0000-0000-0000-000000000001')::text, 'customer', 'completion returns role') from c;
select ok(exists(select 1 from private.verified_sessions where session_id = '20000000-0000-0000-0000-000000000001' and user_id = '10000000-0000-0000-0000-000000000001'), 'completion verifies session');
select throws_ok(format('select public.srv_complete_otp_challenge(%L,%L)', id, '20000000-0000-0000-0000-000000000001'), 'P0001', 'challenge_not_found', 'completion single use') from c;
select throws_ok(format('select * from public.srv_begin_otp_attempt(%L,%L,%L)', id, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'), 'P0001', 'challenge_consumed', 'consumed attempt rejected') from c;
update private.otp_challenges set consumed_at = null, expires_at = now() - interval '1 second' where id in (select id from c);
select throws_ok(format('select * from public.srv_begin_otp_attempt(%L,%L,%L)', id, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'), 'P0001', 'challenge_expired', 'expired attempt rejected') from c;
select throws_ok(format('select public.srv_complete_otp_challenge(%L,%L)', id, '20000000-0000-0000-0000-000000000001'), 'P0001', 'challenge_not_found', 'expired completion rejected') from c;
update private.otp_challenges set expires_at = now() + interval '5 minutes', attempts = 5 where id in (select id from c);
select throws_ok(format('select * from public.srv_begin_otp_attempt(%L,%L,%L)', id, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'), 'P0001', 'too_many_attempts', 'sixth attempt rejected') from c;
select public.srv_create_otp_challenge('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '+15555550101', 'login') from generate_series(1,4);
select throws_ok($$select public.srv_create_otp_challenge('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '+15555550101', 'login')$$, 'P0001', 'rate_limited', 'sixth challenge rate limited');
select ok(not has_function_privilege('authenticated', 'public.srv_reset_test_user_password(uuid,text)', 'execute'), 'authenticated cannot reset test passwords');
select ok(not has_function_privilege('anon', 'public.srv_reset_test_user_password(uuid,text)', 'execute'), 'anon cannot reset test passwords');
select throws_ok($$select public.srv_reset_test_user_password('10000000-0000-0000-0000-000000000001', 'Testing-Password123!')$$, 'P0001', 'invalid_test_account', 'reset cannot target non-test users');
-- srv_reset_test_user_password only accepts the four seeded test emails, so reuse customer1 if
-- this stack is seeded (the whole file runs in a transaction that is rolled back) or create it.
insert into auth.users (id, email, phone, phone_confirmed_at, raw_user_meta_data)
select '10000000-0000-0000-0000-000000000002', 'customer1@instasupply.test', '15555559101', now(), '{}'
where not exists (select 1 from auth.users where email = 'customer1@instasupply.test');
create temp table reset_target on commit drop as
  select id from auth.users where email = 'customer1@instasupply.test';
insert into auth.sessions (id, user_id)
  select '20000000-0000-0000-0000-000000000002', id from reset_target;
select lives_ok($$select public.srv_reset_test_user_password((select id from reset_target), 'Testing-Password123!')$$, 'test account password reset succeeds');
select ok((select encrypted_password = extensions.crypt('Testing-Password123!', encrypted_password) from auth.users where id = (select id from reset_target)), 'new password hashed correctly');
select ok(not exists (select 1 from private.credential_change_grants where user_id = (select id from reset_target)), 'temporary grant removed');
select ok(not exists (select 1 from auth.sessions where user_id = (select id from reset_target)), 'reset revokes old sessions');
select throws_ok($$update auth.users set email = 'changed@example.test' where id = (select id from reset_target)$$, '42501', 'credential_change_requires_verified_session', 'credential lock remains enforced');
select * from finish();
rollback;
