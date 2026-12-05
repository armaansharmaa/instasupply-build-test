begin;
select plan(16);

create function public.auth_spike_privilege_probe() returns integer language sql as $$select 1$$;
select ok(not has_function_privilege('anon', 'public.auth_spike_privilege_probe()', 'execute'), 'new public functions are not executable by anon');
select ok(not has_function_privilege('authenticated', 'public.auth_spike_privilege_probe()', 'execute'), 'new public functions are not executable by authenticated');

insert into auth.users (id, email, encrypted_password, phone, phone_confirmed_at)
values ('00000000-0000-0000-0000-000000000001', 'enrolled@example.test', 'old', '15555559101', now()),
       ('00000000-0000-0000-0000-000000000002', 'unenrolled@example.test', 'old', null, null);

select lives_ok($$update auth.users set last_sign_in_at = now() where id = '00000000-0000-0000-0000-000000000001'$$, 'sign-in bookkeeping is allowed');
select lives_ok($$update auth.users set raw_app_meta_data = '{"provider":"email"}'::jsonb where id = '00000000-0000-0000-0000-000000000001'$$, 'app metadata updates are allowed');
select throws_ok($$update auth.users set phone = '15555559102' where id = '00000000-0000-0000-0000-000000000001'$$, '42501', 'credential_change_requires_verified_session', 'phone change is blocked');
select throws_ok($$update auth.users set encrypted_password = 'new' where id = '00000000-0000-0000-0000-000000000001'$$, '42501', 'credential_change_requires_verified_session', 'password change is blocked');
select throws_ok($$update auth.users set email = 'new@example.test' where id = '00000000-0000-0000-0000-000000000001'$$, '42501', 'credential_change_requires_verified_session', 'email change is blocked');
select throws_ok($$update auth.users set email_change = 'new@example.test' where id = '00000000-0000-0000-0000-000000000001'$$, '42501', 'credential_change_requires_verified_session', 'pending email change is blocked');
select throws_ok($$update auth.users set phone_change = '15555559102' where id = '00000000-0000-0000-0000-000000000001'$$, '42501', 'credential_change_requires_verified_session', 'pending phone change is blocked');
select lives_ok($$update auth.users set phone = '15555559201' where id = '00000000-0000-0000-0000-000000000002'$$, 'unenrolled user can set a phone');
insert into private.credential_change_grants (user_id, expires_at) values ('00000000-0000-0000-0000-000000000001', now() - interval '1 second');
select throws_ok($$update auth.users set phone = '15555559102' where id = '00000000-0000-0000-0000-000000000001'$$, '42501', 'credential_change_requires_verified_session', 'expired grant is rejected');
update private.credential_change_grants set expires_at = now() + interval '5 minutes' where user_id = '00000000-0000-0000-0000-000000000001';
select lives_ok($$update auth.users set phone = '15555559102' where id = '00000000-0000-0000-0000-000000000001'$$, 'future grant permits phone change');
select lives_ok($$update auth.users set encrypted_password = 'new' where id = '00000000-0000-0000-0000-000000000001'$$, 'future grant permits password change');
select lives_ok($$update auth.users set email = 'new@example.test' where id = '00000000-0000-0000-0000-000000000001'$$, 'future grant permits email change');
select lives_ok($$update auth.users set email_change = 'next@example.test' where id = '00000000-0000-0000-0000-000000000001'$$, 'future grant permits pending email change');
select lives_ok($$update auth.users set phone_change = '15555559202' where id = '00000000-0000-0000-0000-000000000001'$$, 'future grant permits pending phone change');
select * from finish();
rollback;
