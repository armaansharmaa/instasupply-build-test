-- Updates driver availability and attempts pending assignments; authenticated drivers only.
create function public.set_driver_online(p_online boolean) returns public.driver_state
language plpgsql security definer set search_path = '' as $$
declare
  result public.driver_state;
  candidate record;
  candidate_id uuid;
  candidates uuid[] := '{}'::uuid[];
begin
  if not private.is_session_verified()
    or private.current_role() is distinct from 'driver'::public.user_role then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if p_online is null then
    raise exception 'invalid_online' using errcode = 'P0001';
  end if;
  if p_online then
    for candidate in
      select o.id from public.orders o join public.deliveries d on d.order_id = o.id
      where d.status = 'unassigned' and o.status = 'confirmed'
      order by d.created_at, d.id for update of o skip locked limit 3
    loop
      candidates := pg_catalog.array_append(candidates, candidate.id);
    end loop;
  end if;
  insert into public.driver_state(driver_id,is_online) values (auth.uid(),p_online)
  on conflict (driver_id) do update set is_online = excluded.is_online returning * into result;
  foreach candidate_id in array candidates loop
    perform 1 from public.deliveries
    where order_id = candidate_id and status = 'unassigned' for update;
    if found then
      perform private.assign_delivery((
        select id from public.deliveries where order_id = candidate_id
      ));
    end if;
  end loop;
  return result;
end $$;

-- Advances an assigned delivery and its order; authenticated drivers only.
create function public.driver_advance_delivery(p_delivery uuid, p_to public.delivery_status)
returns public.deliveries
language plpgsql security definer set search_path = '' as $$
declare
  order_id uuid;
  d public.deliveries;
  old_status public.delivery_status;
begin
  if not private.is_session_verified()
    or private.current_role() is distinct from 'driver'::public.user_role then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select x.order_id into order_id from public.deliveries x where x.id = p_delivery;
  if order_id is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform 1 from public.orders o where o.id = order_id for update;
  select * into d from public.deliveries x where x.id = p_delivery for update;
  if not found or d.driver_id is distinct from auth.uid() then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if d.status = 'cancelled' then
    raise exception 'delivery_cancelled' using errcode = 'P0001';
  end if;
  if not ((d.status = 'assigned' and p_to = 'picked_up')
    or (d.status = 'picked_up' and p_to = 'delivered')) or p_to is null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  old_status := d.status;
  begin
    update public.deliveries
    set status = p_to, picked_up_at = case when p_to = 'picked_up' then now() else picked_up_at end,
      delivered_at = case when p_to = 'delivered' then now() else delivered_at end
    where id = p_delivery returning * into d;
  exception when unique_violation then
    raise exception 'finish_current_delivery' using errcode = 'P0001';
  end;
  if p_to = 'delivered' then
    update public.orders o set status = 'delivered', delivered_at = now() where o.id = order_id;
    delete from public.driver_locations where delivery_id = p_delivery;
  end if;
  insert into private.order_events(order_id,actor,from_state,to_state)
  values (order_id,auth.uid()::text,'delivery/' || old_status::text,'delivery/' || p_to::text);
  return d;
end $$;

-- Registers a push token and retries eligible notifications; verified authenticated users only.
create function public.register_push_token(
  p_token text, p_platform text, p_device_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_session_verified() or private.current_role() is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if p_token is null or pg_catalog.length(p_token) > 200
    or p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[^]]+\]$'
    or p_platform is null or p_platform not in ('ios','android') then
    raise exception 'invalid_push_token' using errcode = 'P0001';
  end if;
  insert into public.push_tokens(token,user_id,platform,device_token)
  values(p_token,auth.uid(),p_platform,p_device_token)
  on conflict(token) do update
  set user_id=excluded.user_id, platform=excluded.platform, device_token=excluded.device_token;
  update private.push_outbox b
  set status='pending', attempts=0, next_attempt_at=now(), last_error=null
  from public.deliveries d
  where b.delivery_id=d.id and b.user_id=auth.uid() and b.status in ('pending','failed')
    and d.driver_id=auth.uid() and d.status='assigned';
end $$;

-- Removes a user's push token; verified authenticated users only.
create function public.unregister_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_session_verified() or private.current_role() is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  delete from public.push_tokens where token=p_token and user_id=auth.uid();
end $$;

-- Records a driver's delivery location and flags excessive speeds; authenticated drivers only.
create function public.upsert_driver_location(
  p_delivery uuid, p_lat float8, p_lng float8, p_heading float8, p_speed float8,
  p_accuracy float8, p_recorded_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.deliveries;
  prev public.driver_locations;
  delivery_order uuid;
  distance_m float8;
  seconds float8;
begin
  if not private.is_session_verified()
    or private.current_role() is distinct from 'driver'::public.user_role then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select order_id into delivery_order from public.deliveries where id=p_delivery;
  if delivery_order is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform 1 from public.orders where id=delivery_order for update;
  select * into d from public.deliveries where id=p_delivery for update;
  if not found or d.driver_id is distinct from auth.uid() then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if d.status <> 'picked_up' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_lat is null or p_lat not between -90 and 90
    or p_lng is null or p_lng not between -180 and 180
    or p_accuracy is null or p_accuracy not between 0 and 500
    or (p_heading is not null and p_heading not between 0 and 360)
    or (p_speed is not null and (
      p_speed < 0 or p_speed = 'NaN'::float8 or p_speed = 'Infinity'::float8
    ))
    or p_recorded_at is null or p_recorded_at < now() - interval '10 minutes'
    or p_recorded_at > now() + interval '30 seconds' then
    raise exception 'invalid_location' using errcode = 'P0001';
  end if;
  select * into prev from public.driver_locations where delivery_id=p_delivery for update;
  if found then
    if p_recorded_at <= prev.recorded_at
      or prev.updated_at > pg_catalog.clock_timestamp() - interval '1 second' then
      return;
    end if;
    seconds := extract(epoch from (p_recorded_at-prev.recorded_at));
    distance_m := 12742000 * pg_catalog.asin(pg_catalog.sqrt(least(1.0,
      pg_catalog.power(pg_catalog.sin(pg_catalog.radians(p_lat-prev.lat)/2),2)
      + pg_catalog.cos(pg_catalog.radians(prev.lat))*pg_catalog.cos(pg_catalog.radians(p_lat))
      * pg_catalog.power(pg_catalog.sin(pg_catalog.radians(p_lng-prev.lng)/2),2)
    )));
    if distance_m / seconds > 200.0/3.6 then
      insert into private.order_events(order_id,actor,to_state,meta)
      values(d.order_id,auth.uid()::text,'location/implied_speed',
        pg_catalog.jsonb_build_object('speed_mps',distance_m/seconds));
    end if;
  end if;
  insert into public.driver_locations(
    delivery_id,driver_id,lat,lng,heading,speed_mps,accuracy_m,recorded_at
  ) values(p_delivery,auth.uid(),p_lat,p_lng,p_heading,p_speed,p_accuracy,p_recorded_at)
  on conflict(delivery_id) do update
  set lat=excluded.lat,lng=excluded.lng,heading=excluded.heading,speed_mps=excluded.speed_mps,
    accuracy_m=excluded.accuracy_m,recorded_at=excluded.recorded_at;
end $$;

revoke all on function
  public.set_driver_online(boolean), public.driver_advance_delivery(uuid,public.delivery_status),
  public.register_push_token(text,text,text), public.unregister_push_token(text),
  public.upsert_driver_location(uuid,float8,float8,float8,float8,float8,timestamptz)
from public,anon,authenticated;
grant execute on function
  public.set_driver_online(boolean), public.driver_advance_delivery(uuid,public.delivery_status),
  public.register_push_token(text,text,text), public.unregister_push_token(text),
  public.upsert_driver_location(uuid,float8,float8,float8,float8,float8,timestamptz)
to authenticated;
