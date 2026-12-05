begin;
select no_plan();
insert into auth.users (id,email,raw_user_meta_data) values
 ('a0000000-0000-4000-8000-000000000001','payment-a@example.test','{"full_name":"Alice Example"}'),
 ('a0000000-0000-4000-8000-000000000002','payment-b@example.test','{"full_name":"Bob Example"}'),
 ('a0000000-0000-4000-8000-000000000003','payment-c@example.test','{"full_name":"Carol Driver"}'),
 ('a0000000-0000-4000-8000-000000000004','payment-d@example.test','{"full_name":"Dave Driver"}');
update public.profiles set role = 'driver' where id in ('a0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000004');
update public.driver_state set is_online = false;
insert into public.driver_state(driver_id,is_online) values ('a0000000-0000-4000-8000-000000000003',true), ('a0000000-0000-4000-8000-000000000004',true);
insert into public.products(id,sku,name,category,unit_label,price_cents,tile_color,icon) values
 ('b0000000-0000-4000-8000-000000000001','PAY-A','Board','Test','each',1000,'#ffffff','box'),
 ('b0000000-0000-4000-8000-000000000002','PAY-B','Screws','Test','each',250,'#ffffff','box');
create function pg_temp.new_order(k uuid) returns public.orders language sql as $$
 select public.srv_create_pending_order('a0000000-0000-4000-8000-000000000001',k,
 '[{"product_id":"b0000000-0000-4000-8000-000000000001","quantity":2},{"product_id":"b0000000-0000-4000-8000-000000000002","quantity":3}]', '123 Test Road',43.6,-79.4,null,999,1300)
$$;
create temp table fixture as select (pg_temp.new_order('c0000000-0000-4000-8000-000000000001')).*;
select is((select subtotal_cents from fixture),2750,'subtotal matches pricing.ts');
select is((select tax_cents from fixture),487,'HST matches pricing.ts');
select is((select total_cents from fixture),4236,'total matches pricing.ts');
select is((pg_temp.new_order('c0000000-0000-4000-8000-000000000001')).id,(select id from fixture),'idempotent order');
select ok(not exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'srv\_%' escape '\' and has_function_privilege('authenticated',p.oid,'execute')), 'authenticated cannot execute srv functions');
select (public.srv_attach_payment_intent((select id from fixture),'pi_fixture')).id;
select is(public.srv_confirm_payment('pi_fixture',1,'cad',(select id from fixture),'evt_mismatch'),'mismatch','amount mismatch rejected');
select is(public.srv_confirm_payment('pi_fixture',4236,'cad','c0000000-0000-4000-8000-000000000002','evt_meta'),'mismatch','metadata mismatch rejected');
select is((select status::text from public.orders where id=(select id from fixture)),'pending_payment','mismatch does not confirm');
select is(public.srv_confirm_payment('pi_fixture',4236,'cad',(select id from fixture),'evt_ok'),'confirmed','payment confirmed');
select is(public.srv_confirm_payment('pi_fixture',4236,'cad',(select id from fixture),'evt_duplicate'),'already_paid','duplicate is idempotent');
select is((select count(*) from public.deliveries where order_id=(select id from fixture)),1::bigint,'one delivery');
select is((select customer_first_name from public.deliveries where order_id=(select id from fixture)),'Alice','customer snapshot');
select is((select driver_id from public.deliveries where order_id=(select id from fixture)),'a0000000-0000-4000-8000-000000000003'::uuid,'tie picks oldest driver');
create temp table fixture2 as select (pg_temp.new_order('c0000000-0000-4000-8000-000000000002')).*;
select (public.srv_attach_payment_intent((select id from fixture2),'pi_fixture2')).id;
select is(public.srv_confirm_payment('pi_fixture2',4236,'cad',(select id from fixture2),'evt_2'),'confirmed','second payment confirmed');
select is((select driver_id from public.deliveries where order_id=(select id from fixture2)),'a0000000-0000-4000-8000-000000000004'::uuid,'least busy driver selected');
select throws_ok(format('select public.srv_request_cancel(%L,%L)',(select id from fixture),'a0000000-0000-4000-8000-000000000002'),'P0001','not_found','non-owner cannot cancel');
select is(public.srv_request_cancel((select id from fixture),'a0000000-0000-4000-8000-000000000001')->>'action','refund','paid cancellation requests refund');
select is(public.srv_request_cancel((select id from fixture),'a0000000-0000-4000-8000-000000000001')->>'action','refund','pending refund redriven');
select public.srv_mark_refund('pi_fixture','re_fixture','succeeded',4236);
select is((select payment_status::text from public.orders where id=(select id from fixture)),'refunded','refund succeeded');
select is((select refunded_amount_cents from public.orders where id=(select id from fixture)),4236,'refunded amount persisted');
select is(public.srv_confirm_payment('pi_fixture',4236,'cad',(select id from fixture),'evt_late'),'already_refunding','late success cannot reopen refund');
select is(public.srv_request_cancel((select id from fixture),'a0000000-0000-4000-8000-000000000001')->>'action','none','terminal cancellation is idempotent');
update public.deliveries set status='picked_up' where order_id=(select id from fixture2);
select throws_ok(format('select public.srv_request_cancel(%L,%L)',(select id from fixture2),'a0000000-0000-4000-8000-000000000001'),'P0001','not_cancellable','pickup cannot be cancelled');
update public.driver_state set is_online=false;
create temp table fixture3 as select (pg_temp.new_order('c0000000-0000-4000-8000-000000000003')).*;
select (public.srv_attach_payment_intent((select id from fixture3),'pi_fixture3')).id;
select is(public.srv_confirm_payment('pi_fixture3',4236,'cad',(select id from fixture3),'evt_3'),'confirmed','third payment confirmed');
select is((select status::text from public.deliveries where order_id=(select id from fixture3)),'unassigned','no online driver remains unassigned');
create temp table fixture4 as select (pg_temp.new_order('c0000000-0000-4000-8000-000000000004')).*;
select (public.srv_attach_payment_intent((select id from fixture4),'pi_fixture4')).id;
select is(public.srv_request_cancel((select id from fixture4),'a0000000-0000-4000-8000-000000000001')->>'action','void_pi','unpaid cancellation requests void');
select is(public.srv_request_cancel((select id from fixture4),'a0000000-0000-4000-8000-000000000001')->>'action','void_pi','void redriven');
select public.srv_mark_voided('pi_fixture4');
select is(public.srv_confirm_payment('pi_fixture4',4236,'cad',(select id from fixture4),'evt_race'),'refund_required','late success after void needs refund');
select public.srv_mark_refund('pi_fixture4','re_old','failed',4236);
select is((select payment_status::text from public.orders where id=(select id from fixture4)),'refund_failed','failed refund persists');
select (public.srv_bump_refund_attempt((select id from fixture4))).id;
select public.srv_mark_refund('pi_fixture4','re_old','failed',4236);
select is((select payment_status::text from public.orders where id=(select id from fixture4)),'refund_pending','stale failure cannot corrupt next attempt');
update public.driver_state set is_online=true where driver_id='a0000000-0000-4000-8000-000000000003';
select public.srv_assign_delivery((select id from fixture3));
select is((select status::text from public.deliveries where order_id=(select id from fixture3)),'assigned','reconcile assigns previously unassigned delivery');
select is((select count(*) from private.order_events where order_id=(select id from fixture3) and to_state='delivery/assigned'),1::bigint,'assignment is audited');
insert into public.products(id,sku,name,category,unit_label,price_cents,tile_color,icon) values ('b0000000-0000-4000-8000-000000000003','PAY-HALF','Half','Test','each',51,'#ffffff','box');
create temp table fixture5 as select (public.srv_create_pending_order('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000005','[{"product_id":"b0000000-0000-4000-8000-000000000003","quantity":1}]','123 Test Road',43.6,-79.4,null,999,1300)).*;
select is((select tax_cents from fixture5),137,'SQL rounds half-cent HST up');
select is((select total_cents from fixture5),1187,'SQL half-cent cart total');
select throws_ok($$select public.srv_create_pending_order('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000006','[{"product_id":"b0000000-0000-4000-8000-000000000001","quantity":0}]','123 Test Road',43.6,-79.4,null,999,1300)$$,'P0001','invalid_quantity','SQL rejects zero quantity');
select throws_ok($$select public.srv_create_pending_order('a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000006','[{"product_id":"b0000000-0000-4000-8000-000000000001","quantity":1},{"product_id":"b0000000-0000-4000-8000-000000000001","quantity":1}]','123 Test Road',43.6,-79.4,null,999,1300)$$,'P0001','duplicate_product','SQL rejects duplicate product');
select is(public.srv_begin_stripe_event('evt_test_dedupe','test',null),false,'new event not processed');
select public.srv_finish_stripe_event('evt_test_dedupe');
select is(public.srv_begin_stripe_event('evt_test_dedupe','test',null),true,'processed event deduplicated');
select public.srv_request_cancel((select id from fixture5),'a0000000-0000-4000-8000-000000000001');
update public.orders set created_at=now()-interval '25 hours' where id=(select id from fixture5);
select ok(exists(select 1 from public.srv_reconcile_candidates() where id=(select id from fixture5)),'orphan search retries even after one day');
select * from finish();
rollback;
