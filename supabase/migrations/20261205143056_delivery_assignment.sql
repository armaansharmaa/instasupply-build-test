-- Assigns a delivery to an available driver; internal calls only.
create function private.assign_delivery(p_delivery uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  driver uuid;
  first_name text;
  assigned_order uuid;
begin
  select ds.driver_id into driver from public.driver_state ds where ds.is_online
  order by (
    select count(*) from public.deliveries d
    where d.driver_id = ds.driver_id and d.status in ('assigned','picked_up')
  ), ds.updated_at, ds.driver_id
  for update of ds skip locked limit 1;
  if driver is not null then
    select pg_catalog.split_part(full_name,' ',1) into first_name
    from public.profiles where id = driver;
    update public.deliveries
    set driver_id = driver, driver_first_name = first_name, status = 'assigned', assigned_at = now()
    where id = p_delivery and status = 'unassigned' returning order_id into assigned_order;
    if assigned_order is not null then
      insert into private.order_events(order_id,actor,from_state,to_state)
      values(assigned_order,'system','delivery/unassigned','delivery/assigned');
    end if;
  end if;
end $$;
revoke all on function private.assign_delivery(uuid) from public, anon, authenticated;

-- Assigns an unassigned delivery for a confirmed order; service_role only.
create function public.srv_assign_delivery(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d uuid;
  state public.order_status;
begin
  select status into state from public.orders where id = p_order for update;
  if state <> 'confirmed' then
    return;
  end if;
  select id into d from public.deliveries
  where order_id = p_order and status = 'unassigned' for update;
  if d is not null then
    perform private.assign_delivery(d);
  end if;
end $$;
revoke all on function public.srv_assign_delivery(uuid) from public, anon, authenticated;
grant execute on function public.srv_assign_delivery(uuid) to service_role;
