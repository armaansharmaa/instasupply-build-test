grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
grant select on public.profiles, public.driver_state, public.depots, public.products,
  public.orders, public.order_items, public.deliveries, public.driver_locations, public.push_tokens to authenticated;
grant update (full_name) on public.profiles to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
grant usage on schema private to service_role;
grant all on all tables in schema private to service_role;
grant all on all sequences in schema private to service_role;
grant execute on function private.generate_order_short_code() to service_role;
alter default privileges in schema private grant all on tables to service_role;
alter default privileges in schema private grant all on sequences to service_role;

create policy profiles_select_own on public.profiles for select to authenticated
using ((select private.is_session_verified()) and id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
using ((select private.is_session_verified()) and id = (select auth.uid()))
with check ((select private.is_session_verified()) and id = (select auth.uid()));
create policy driver_state_select_own on public.driver_state for select to authenticated
using ((select private.is_session_verified()) and (select private.current_role()) = 'driver' and driver_id = (select auth.uid()));
create policy depots_select on public.depots for select to authenticated
using ((select private.is_session_verified()));
create policy products_select_active on public.products for select to authenticated
using ((select private.is_session_verified()) and is_active);
create policy orders_select_own on public.orders for select to authenticated
using ((select private.is_session_verified()) and (select private.current_role()) = 'customer' and customer_id = (select auth.uid()));
create policy order_items_select_own on public.order_items for select to authenticated
using ((select private.is_session_verified()) and (select private.current_role()) = 'customer'
  and exists (select 1 from public.orders o where o.id = order_items.order_id and o.customer_id = (select auth.uid())));
create policy deliveries_select_own on public.deliveries for select to authenticated
using ((select private.is_session_verified()) and (
  ((select private.current_role()) = 'customer' and customer_id = (select auth.uid()))
  or ((select private.current_role()) = 'driver' and driver_id = (select auth.uid()))));
create policy driver_locations_select on public.driver_locations for select to authenticated
using ((select private.is_session_verified()) and (
  ((select private.current_role()) = 'driver' and driver_id = (select auth.uid()))
  or ((select private.current_role()) = 'customer' and exists (
    select 1 from public.deliveries d where d.id = driver_locations.delivery_id
      and d.customer_id = (select auth.uid()) and d.status = 'picked_up'))));
create policy push_tokens_select_own on public.push_tokens for select to authenticated
using ((select private.is_session_verified()) and user_id = (select auth.uid()));
