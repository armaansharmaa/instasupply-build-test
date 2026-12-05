begin;
select no_plan();
insert into auth.users(id,email,raw_user_meta_data) values
 ('a1000000-0000-4000-8000-000000000001','delivery-c@example.test','{"full_name":"Customer"}'),
 ('a1000000-0000-4000-8000-000000000002','delivery-d1@example.test','{"full_name":"Driver One"}'),
 ('a1000000-0000-4000-8000-000000000003','delivery-d2@example.test','{"full_name":"Driver Two"}');
update public.profiles set role='driver' where id in ('a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003');
update public.driver_state set is_online=false;
insert into public.driver_state(driver_id,is_online) values ('a1000000-0000-4000-8000-000000000002',false),('a1000000-0000-4000-8000-000000000003',false);
insert into auth.sessions(id,user_id) values
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001'),
 ('a2000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000002'),
 ('a2000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000003');
insert into private.verified_sessions select id,user_id,now(),now() from auth.sessions where id::text like 'a2000000%';
insert into public.orders(id,customer_id,status,payment_status,subtotal_cents,delivery_fee_cents,tax_cents,total_cents,dropoff_address,dropoff_lat,dropoff_lng,idempotency_key)
select ('a3000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,'a1000000-0000-4000-8000-000000000001','confirmed','paid',100,0,0,100,'100 Test Street',43,-79,('a4000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid from generate_series(1,5) i;
insert into public.deliveries(id,order_id,customer_id,status,pickup_name,pickup_address,pickup_lat,pickup_lng,dropoff_address,dropoff_lat,dropoff_lng,customer_first_name,items_summary,created_at)
select ('a5000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,('a3000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,'a1000000-0000-4000-8000-000000000001','unassigned','Depot','Depot address',43,-79,'100 Test Street',43,-79,'Customer','[{"quantity":1}]',now()+i*interval '1 second' from generate_series(1,5) i;
set local request.jwt.claims='{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"a2000000-0000-4000-8000-000000000002"}';
select lives_ok('select public.set_driver_online(true)','driver goes online');
select is((select count(*) from public.deliveries where driver_id='a1000000-0000-4000-8000-000000000002'),3::bigint,'online assigns only three oldest');
select is((select count(*) from private.push_outbox where kind='new_delivery' and delivery_id::text like 'a5000000%'),3::bigint,'one outbox row per assignment');
select lives_ok('select public.set_driver_online(true)','repeat online');
select is((select count(*) from private.push_outbox where kind='new_delivery' and delivery_id::text like 'a5000000%'),5::bigint,'remaining assignments queued once');
select lives_ok('select public.set_driver_online(false)','offline works when no delivery candidates');
select lives_ok('select public.set_driver_online(true)','online works when no delivery candidates');
set local request.jwt.claims='{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"a2000000-0000-4000-8000-000000000003"}';
select lives_ok('select public.set_driver_online(true)','second driver online');
update public.deliveries set driver_id=null,status='unassigned' where id='a5000000-0000-4000-8000-000000000005';
select public.srv_assign_delivery('a3000000-0000-4000-8000-000000000005');
select is((select driver_id from public.deliveries where id='a5000000-0000-4000-8000-000000000005'),'a1000000-0000-4000-8000-000000000003'::uuid,'least busy driver selected');
select throws_ok($$select public.driver_advance_delivery('a5000000-0000-4000-8000-000000000001','picked_up')$$,'P0001','not_found','non-owner cannot advance');
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,10,now())$$,'P0001','not_found','non-owner cannot write location');
set local request.jwt.claims='{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"a2000000-0000-4000-8000-000000000002"}';
select throws_ok($$select public.driver_advance_delivery('a5000000-0000-4000-8000-000000000001','delivered')$$,'P0001','invalid_transition','cannot skip pickup');
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,10,now())$$,'P0001','invalid_transition','cannot track before pickup');
select lives_ok($$select public.driver_advance_delivery('a5000000-0000-4000-8000-000000000001','picked_up')$$,'pickup succeeds');
select throws_ok($$select public.driver_advance_delivery('a5000000-0000-4000-8000-000000000002','picked_up')$$,'P0001','finish_current_delivery','only one pickup');
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',91,-79,null,null,10,now())$$,'P0001','invalid_location','invalid latitude rejected');
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,501,now())$$,'P0001','invalid_location','invalid accuracy rejected');
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,10,now()-interval '11 minutes')$$,'P0001','invalid_location','stale recording rejected');
select lives_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,10,now()-interval '5 seconds')$$,'valid location saved');
select lives_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',44,-79,null,null,10,now())$$,'throttled update ignored');
select is((select lat from public.driver_locations where delivery_id='a5000000-0000-4000-8000-000000000001'),43::float8,'throttle preserves location');
update public.driver_locations set updated_at=clock_timestamp()-interval '2 seconds' where delivery_id='a5000000-0000-4000-8000-000000000001';
-- Bypass the updated_at trigger to exercise a previous observation.
alter table public.driver_locations disable trigger set_updated_at;
update public.driver_locations set updated_at=clock_timestamp()-interval '2 seconds' where delivery_id='a5000000-0000-4000-8000-000000000001';
alter table public.driver_locations enable trigger set_updated_at;
select lives_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',44,-79,null,null,10,now())$$,'fast location accepted');
select is((select count(*) from private.order_events where to_state='location/implied_speed' and order_id='a3000000-0000-4000-8000-000000000001'),1::bigint,'implied speed audited');
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,10,now()+interval '31 seconds')$$,'P0001','invalid_location','future recording rejected');
select lives_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',45,-79,null,null,10,now()-interval '1 second')$$,'out-of-order location ignored');
select is((select lat from public.driver_locations where delivery_id='a5000000-0000-4000-8000-000000000001'),44::float8,'out-of-order update does not overwrite');
select lives_ok($$select public.driver_advance_delivery('a5000000-0000-4000-8000-000000000001','delivered')$$,'delivery completed');
select is((select status::text from public.orders where id='a3000000-0000-4000-8000-000000000001'),'delivered','order completed');
select ok(not exists(select 1 from public.driver_locations where delivery_id='a5000000-0000-4000-8000-000000000001'),'location removed on completion');
update private.push_outbox set attempts=4 where delivery_id='a5000000-0000-4000-8000-000000000003' and kind='new_delivery';
select public.srv_outbox_mark_sent((select id from private.push_outbox where delivery_id='a5000000-0000-4000-8000-000000000003' and kind='new_delivery'),'[]'::jsonb,false);
select is((select status from private.push_outbox where delivery_id='a5000000-0000-4000-8000-000000000003' and kind='new_delivery'),'failed','fifth send failure is terminal');
select lives_ok($$select public.register_push_token('ExpoPushToken[requeue]','android')$$,'register token requeues failed assignment');
select is((select status from private.push_outbox where delivery_id='a5000000-0000-4000-8000-000000000003' and kind='new_delivery'),'pending','failed assignment requeued');
select is((select attempts from private.push_outbox where delivery_id='a5000000-0000-4000-8000-000000000003' and kind='new_delivery'),0,'requeue resets attempts');
select public.unregister_push_token('ExpoPushToken[requeue]');
select throws_ok($$select public.register_push_token('bad','ios')$$,'P0001','invalid_push_token','token validated');
select throws_ok($$select public.register_push_token('ExpoPushToken[' || repeat('x',200) || ']','ios')$$,'P0001','invalid_push_token','oversized token rejected');
select throws_ok($$select public.register_push_token('ExpoPushToken[x]','web')$$,'P0001','invalid_push_token','platform validated');
select lives_ok($$select public.register_push_token('ExpoPushToken[x]','ios')$$,'token registered');
select is((select count(*) from public.push_tokens where token='ExpoPushToken[x]'),1::bigint,'token stored');
set local request.jwt.claims='{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"a2000000-0000-4000-8000-000000000001"}';
select throws_ok($$select public.upsert_driver_location('a5000000-0000-4000-8000-000000000001',43,-79,null,null,10,now())$$,'P0001','forbidden','customer cannot track');
select lives_ok($$select public.unregister_push_token('ExpoPushToken[x]')$$,'customer cannot delete another token');
select is((select count(*) from public.push_tokens where token='ExpoPushToken[x]'),1::bigint,'foreign token retained');
select lives_ok($$select public.register_push_token('ExpoPushToken[x]','android')$$,'device token can change owners');
select lives_ok($$select public.unregister_push_token('ExpoPushToken[x]')$$,'owner can unregister');
select is((select count(*) from public.push_tokens where token='ExpoPushToken[x]'),0::bigint,'token removed');
update public.deliveries set status='cancelled' where id='a5000000-0000-4000-8000-000000000002';
select is((select count(*) from private.push_outbox where delivery_id='a5000000-0000-4000-8000-000000000002' and kind='cancelled'),1::bigint,'cancel push queued');
set local request.jwt.claims='{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"a2000000-0000-4000-8000-000000000002"}';
select throws_ok($$select public.driver_advance_delivery('a5000000-0000-4000-8000-000000000002','picked_up')$$,'P0001','delivery_cancelled','cancelled delivery cannot advance');
update public.deliveries set driver_id='a1000000-0000-4000-8000-000000000002',status='cancelled' where id='a5000000-0000-4000-8000-000000000005';
select is((select count(*) from private.push_outbox where delivery_id='a5000000-0000-4000-8000-000000000005' and user_id='a1000000-0000-4000-8000-000000000002' and kind='cancelled'),1::bigint,'simultaneous reassignment and cancellation queues cancellation');
select ok(not exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'srv\_outbox\_%' escape '\' or p.proname='srv_delete_push_token') and has_function_privilege('authenticated',p.oid,'execute')),'outbox RPCs service only');
select * from finish();
rollback;
