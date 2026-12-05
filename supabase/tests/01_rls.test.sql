begin;
select no_plan();

insert into auth.users (id, email, phone, phone_confirmed_at, raw_user_meta_data) values
  ('10000000-0000-0000-0000-000000000001', 'a@example.test', '15555551001', now(), jsonb_build_object('full_name', repeat('A', 100), 'role', 'driver')),
  ('10000000-0000-0000-0000-000000000002', 'b@example.test', '15555551002', now(), '{"full_name":"B"}'),
  ('10000000-0000-0000-0000-000000000003', 'c@example.test', '15555551003', now(), '{"full_name":"C"}'),
  ('10000000-0000-0000-0000-000000000004', 'd@example.test', '15555551004', now(), '{"full_name":"D"}');
select is((select role::text from public.profiles where id = '10000000-0000-0000-0000-000000000001'), 'customer', 'signup ignores metadata role');
select is((select char_length(full_name) from public.profiles where id = '10000000-0000-0000-0000-000000000001'), 80, 'signup truncates name');
select is((select phone from public.profiles where id = '10000000-0000-0000-0000-000000000001'), '15555551001', 'signup copies phone');
insert into private.credential_change_grants values ('10000000-0000-0000-0000-000000000001', now() + interval '1 minute');
update auth.users set phone = '15555551101' where id = '10000000-0000-0000-0000-000000000001';
select is((select phone from public.profiles where id = '10000000-0000-0000-0000-000000000001'), '15555551101', 'auth phone change syncs profile');
delete from private.credential_change_grants;
update public.profiles set role = 'driver' where id in ('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004');
insert into public.driver_state (driver_id, is_online) values
  ('10000000-0000-0000-0000-000000000003', true), ('10000000-0000-0000-0000-000000000004', false);
insert into auth.sessions (id, user_id, not_after) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', now() + interval '1 hour'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', null),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004', null),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', null),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', now() - interval '1 second'),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000002', null);
insert into private.verified_sessions (session_id, user_id) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004'),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001');
insert into public.products (sku, name, category, unit_label, price_cents, tile_color, icon, is_active)
values ('INACTIVE-TEST', 'Inactive', 'Test', 'each', 100, '#FFFFFF', 'box', false);
insert into public.orders (id, customer_id, subtotal_cents, delivery_fee_cents, tax_cents, total_cents, dropoff_address, dropoff_lat, dropoff_lng, idempotency_key)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 498, 100, 78, 676, '123 Test Street', 43.6, -79.4, '40000000-0000-0000-0000-000000000001');
insert into public.order_items (order_id, product_id, name_snapshot, unit_price_cents, quantity)
select '30000000-0000-0000-0000-000000000001', id, name, price_cents, 2 from public.products where sku = 'LUM-2408';
insert into public.deliveries (id, order_id, customer_id, driver_id, status, pickup_name, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, customer_first_name, items_summary)
values ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'assigned', 'Depot', 'Depot Street', 43.6, -79.4, '123 Test Street', 43.6, -79.4, 'A', '[]');
insert into public.driver_locations (delivery_id, driver_id, lat, lng)
values ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 43.6, -79.4);
insert into public.push_tokens (token, user_id, platform) values
  ('A-token', '10000000-0000-0000-0000-000000000001', 'ios'),
  ('B-token', '10000000-0000-0000-0000-000000000002', 'android'),
  ('C-token', '10000000-0000-0000-0000-000000000003', 'ios');

select ok(not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity), 'all public tables enable RLS');
select ok(not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relforcerowsecurity), 'public tables do not force RLS');
select is((select count(*) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')), 2::bigint, 'only two private functions executable by authenticated');
select ok(has_function_privilege('authenticated', 'private.is_session_verified()', 'execute') and has_function_privilege('authenticated', 'private.current_role()', 'execute'), 'both policy helpers granted');
select ok(not has_table_privilege('authenticated', 'private.verified_sessions', 'select'), 'verified sessions are private');
select ok(not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')), 'anon has no public table privileges');
select ok(not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('authenticated', c.oid, 'insert, update, delete, truncate, references, trigger')), 'authenticated has no table-wide write privileges');
create table public.default_privilege_probe (id integer);
select ok(not has_table_privilege('anon', 'public.default_privilege_probe', 'select, insert, update, delete, truncate, references, trigger'), 'new public tables grant no anon privileges by default');
select ok(not has_table_privilege('authenticated', 'public.default_privilege_probe', 'select, insert, update, delete, truncate, references, trigger'), 'new public tables grant no authenticated privileges by default');
select ok(has_table_privilege('service_role', 'public.default_privilege_probe', 'select, insert, update, delete, truncate, references, trigger'), 'new public tables grant service role privileges by default');
drop table public.default_privilege_probe;
select matches((select short_code from public.orders where id = '30000000-0000-0000-0000-000000000001'), '^IS-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$', 'order code uses unambiguous alphabet');
select is((select line_total_cents from public.order_items where order_id = '30000000-0000-0000-0000-000000000001'), 996, 'line total is generated');

set local role anon;
select throws_ok(format('select * from public.%I', t), '42501', format('permission denied for table %s', t), 'anon cannot select ' || t)
from unnest(array['profiles', 'driver_state', 'depots', 'products', 'orders', 'order_items', 'deliveries', 'driver_locations', 'push_tokens']) as t;
select throws_ok('select public.session_status()', '42501', 'permission denied for function session_status', 'anon cannot call session_status');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000005"}';
select is((xpath('/row/cnt/text()', query_to_xml(format('select count(*) as cnt from public.%I', t), false, true, '')))[1]::text::integer, 0, 'unverified sees no ' || t)
from unnest(array['profiles', 'driver_state', 'depots', 'products', 'orders', 'order_items', 'deliveries', 'driver_locations', 'push_tokens']) as t;
select is(public.session_status(), '{"role":"customer","phone_confirmed":true,"verified":false}'::jsonb, 'unverified session_status');
select results_eq($$with changed as (update public.profiles set full_name = 'Blocked' returning 1) select count(*) from changed$$, $$values (0::bigint)$$, 'unverified cannot update own name');

set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000006"}';
select is((public.session_status()->>'verified')::boolean, false, 'expired session is not verified');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000002"}';
select is((public.session_status()->>'verified')::boolean, false, 'another user session is not verified');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000007"}';
select is((public.session_status()->>'verified')::boolean, false, 'auth session must belong to verified user');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is((public.session_status()->>'verified')::boolean, false, 'missing session claim is not verified');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000001"}';
select is(public.session_status(), '{"role":"customer","phone_confirmed":true,"verified":true}'::jsonb, 'verified customer session_status');
select is((select count(*) from public.orders), 1::bigint, 'A sees own order');
select is((select count(*) from public.order_items), 1::bigint, 'A sees own item');
select is((select count(*) from public.deliveries), 1::bigint, 'A sees own delivery');
select is((select count(*) from public.driver_locations), 0::bigint, 'A cannot see location before pickup');
select is((select count(*) from public.profiles), 1::bigint, 'A sees only own profile');
select is((select count(*) from public.push_tokens), 1::bigint, 'A sees only own token');
select is((select count(*) from public.depots), 1::bigint, 'A sees depot');
select is((select count(*) from public.products), 8::bigint, 'A sees active products only');
select is((select count(*) from public.products where sku = 'INACTIVE-TEST'), 0::bigint, 'inactive product invisible');
select throws_ok($$update public.profiles set role = 'driver'$$, '42501', 'permission denied for table profiles', 'A cannot promote self');
select results_eq($$with changed as (update public.profiles set full_name = 'Alice' where id = '10000000-0000-0000-0000-000000000001' returning 1) select count(*) from changed$$, $$values (1::bigint)$$, 'A updates own name');
select results_eq($$with changed as (update public.profiles set full_name = 'Attacker' where id = '10000000-0000-0000-0000-000000000002' returning 1) select count(*) from changed$$, $$values (0::bigint)$$, 'A cannot update B name');
select throws_ok(format('insert into public.%I default values', t), '42501', format('permission denied for table %s', t), 'A cannot insert ' || t)
from unnest(array['orders', 'deliveries', 'driver_locations']) as t;
select throws_ok(format('update public.%I set updated_at = now()', t), '42501', format('permission denied for table %s', t), 'A cannot update ' || t)
from unnest(array['orders', 'deliveries', 'driver_locations']) as t;
select throws_ok(format('delete from public.%I', t), '42501', format('permission denied for table %s', t), 'A cannot delete ' || t)
from unnest(array['orders', 'deliveries', 'driver_locations']) as t;
reset role;
update public.deliveries set status = 'picked_up' where id = '50000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((select count(*) from public.driver_locations), 1::bigint, 'A sees location during pickup');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000002"}';
select is((select count(*) from public.orders), 0::bigint, 'B cannot see A order');
select is((select count(*) from public.order_items), 0::bigint, 'B cannot see A items');
select is((select count(*) from public.deliveries), 0::bigint, 'B cannot see A delivery');
select is((select count(*) from public.driver_locations), 0::bigint, 'B cannot see A location even during pickup');
select is((select count(*) from public.profiles), 1::bigint, 'B sees only own profile');
select is((select count(*) from public.push_tokens), 1::bigint, 'B sees only own token');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000003"}';
select is(public.session_status(), '{"role":"driver","phone_confirmed":true,"verified":true}'::jsonb, 'verified driver session_status');
select is((select count(*) from public.deliveries), 1::bigint, 'C sees assigned delivery');
select is((select count(*) from public.driver_locations), 1::bigint, 'C sees own location');
select is((select count(*) from public.driver_state), 1::bigint, 'C sees own driver state');
select is((select count(*) from public.orders), 0::bigint, 'C cannot see A order');
select is((select count(*) from public.order_items), 0::bigint, 'C cannot see A items');
select is((select count(*) from public.profiles where id = '10000000-0000-0000-0000-000000000001'), 0::bigint, 'C cannot see A profile');
select is((select count(*) from public.push_tokens), 1::bigint, 'C sees only own token');
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000004","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000004"}';
select is((select count(*) from public.deliveries), 0::bigint, 'D cannot see C delivery');
select is((select count(*) from public.driver_locations), 0::bigint, 'D cannot see C location');
select is((select count(*) from public.orders), 0::bigint, 'D cannot see A order');
select is((select count(*) from public.order_items), 0::bigint, 'D cannot see A items');
select is((select count(*) from public.profiles where id = '10000000-0000-0000-0000-000000000001'), 0::bigint, 'D cannot see A profile');
reset role;
update public.deliveries set status = 'delivered' where id = '50000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000001"}';
select is((select count(*) from public.driver_locations), 0::bigint, 'A cannot see location after delivery');
reset role;
delete from auth.sessions where id = '20000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((public.session_status()->>'verified')::boolean, false, 'deleted auth session loses verification');
select is((select count(*) from public.orders), 0::bigint, 'deleted auth session loses access');
reset role;
update auth.users set phone_confirmed_at = null where id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated","session_id":"20000000-0000-0000-0000-000000000002"}';
select is(public.session_status(), '{"role":"customer","phone_confirmed":false,"verified":true}'::jsonb, 'session_status reports an unconfirmed phone independently of verification');
reset role;
-- Reproduce a collision by restarting the same random sequence.
do $$begin perform pg_catalog.setseed(0.42); end$$;
update public.orders set short_code = private.generate_order_short_code() where id = '30000000-0000-0000-0000-000000000001';
do $$begin perform pg_catalog.setseed(0.42); end$$;
-- Service-role inserts must be able to use the private default code generator.
set local role service_role;
select lives_ok($$insert into public.orders (id, customer_id, subtotal_cents, delivery_fee_cents, tax_cents, total_cents, dropoff_address, dropoff_lat, dropoff_lng, idempotency_key) values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 498, 100, 78, 676, '123 Test Street', 43.6, -79.4, '40000000-0000-0000-0000-000000000002')$$, 'service role retries a colliding generated code');
reset role;
update public.deliveries set status = 'picked_up' where id = '50000000-0000-0000-0000-000000000001';
select throws_ok($$insert into public.deliveries (order_id, customer_id, driver_id, status, pickup_name, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, customer_first_name, items_summary) values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'picked_up', 'Depot', 'Depot Street', 43.6, -79.4, '123 Test Street', 43.6, -79.4, 'A', '[]')$$, '23505', 'duplicate key value violates unique constraint "one_active_pickup"', 'driver cannot have two picked-up deliveries');
select lives_ok($$insert into public.deliveries (order_id, customer_id, driver_id, status, pickup_name, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, customer_first_name, items_summary) values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'assigned', 'Depot', 'Depot Street', 43.6, -79.4, '123 Test Street', 43.6, -79.4, 'A', '[]')$$, 'driver can have another assigned delivery');
select * from finish();
rollback;
