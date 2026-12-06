create table private.refund_attempts (
  refund_id text primary key,
  order_id uuid not null references public.orders(id),
  attempt int not null
);
create table private.reconcile_runs (
  order_id uuid primary key references public.orders(id),
  attempted_at timestamptz not null
);
create table private.orphan_sweeps (
  order_id uuid primary key references public.orders(id),
  swept_at timestamptz not null default now()
);

-- Creates an idempotent pending order from a validated cart; service_role only.
create function public.srv_create_pending_order(
  p_customer uuid, p_idem uuid, p_items jsonb, p_address text, p_lat float8, p_lng float8,
  p_notes text, p_fee int, p_tax_rate_bp int
)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  line jsonb;
  product public.products;
  subtotal bigint := 0;
  tax bigint;
  total bigint;
  n int;
  qty int;
  seen uuid[] := '{}';
  pid uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_customer::text, 0));
  select * into o from public.orders where customer_id = p_customer and idempotency_key = p_idem;
  if found then
    return o;
  end if;
  if (
    select count(*) from public.orders
    where customer_id = p_customer and status = 'pending_payment'
      and created_at > now() - interval '1 hour'
  ) >= 3 then
    raise exception 'too_many_pending';
  end if;
  if pg_catalog.jsonb_typeof(p_items) <> 'array' then
    raise exception 'empty_cart';
  end if;
  n := pg_catalog.jsonb_array_length(p_items);
  if n = 0 then
    raise exception 'empty_cart';
  end if;
  if n > 20 then
    raise exception 'too_many_lines';
  end if;
  for line in select * from pg_catalog.jsonb_array_elements(p_items) loop
    pid := (line->>'product_id')::uuid;
    if pid = any(seen) then
      raise exception 'duplicate_product';
    end if;
    seen := pg_catalog.array_append(seen, pid);
    if pg_catalog.jsonb_typeof(line->'quantity') <> 'number'
      or (line->>'quantity') !~ '^[0-9]+$'
      or (line->>'quantity')::numeric not between 1 and 99 then
      raise exception 'invalid_quantity';
    end if;
    qty := (line->>'quantity')::int;
    select * into product from public.products where id = pid for share;
    if not found then
      raise exception 'unknown_product';
    end if;
    if not product.is_active then
      raise exception 'inactive_product';
    end if;
    subtotal := subtotal + product.price_cents::bigint * qty;
    if subtotal > 1000000 then
      raise exception 'total_too_high';
    end if;
  end loop;
  tax := ((subtotal + p_fee) * p_tax_rate_bp + 5000) / 10000;
  total := subtotal + p_fee + tax;
  if total > 1000000 then
    raise exception 'total_too_high';
  end if;
  if total < 50 then
    raise exception 'total_too_low';
  end if;
  insert into public.orders(
    customer_id,idempotency_key,subtotal_cents,delivery_fee_cents,tax_cents,total_cents,
    dropoff_address,dropoff_lat,dropoff_lng,notes
  )
  values (p_customer,p_idem,subtotal,p_fee,tax,total,p_address,p_lat,p_lng,p_notes)
  returning * into o;
  insert into public.order_items(order_id,product_id,name_snapshot,unit_price_cents,quantity)
    select o.id, p.id, p.name, p.price_cents, (i->>'quantity')::int
    from pg_catalog.jsonb_array_elements(p_items) i
    join public.products p on p.id = (i->>'product_id')::uuid;
  insert into private.order_events(order_id,actor,to_state)
  values(o.id,p_customer::text,'pending_payment/unpaid');
  return o;
end $$;

-- Attaches a payment intent to an unpaid pending order; service_role only.
create function public.srv_attach_payment_intent(p_order uuid, p_pi text) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'pending_payment' or o.payment_status <> 'unpaid' then
    raise exception 'order_not_payable';
  end if;
  if o.stripe_payment_intent_id is not null and o.stripe_payment_intent_id <> p_pi then
    raise exception 'order_not_payable';
  end if;
  if o.stripe_payment_intent_id is null then
    update public.orders set stripe_payment_intent_id = p_pi where id = p_order returning * into o;
    insert into private.order_events(order_id,actor,from_state,to_state,meta)
    values(o.id,'system','pending_payment/unpaid','pending_payment/unpaid',
      pg_catalog.jsonb_build_object('payment_intent_attached',true));
  end if;
  return o;
end $$;

-- Confirms a Stripe payment and creates its delivery; service_role only.
create function public.srv_confirm_payment(
  p_pi text, p_amount int, p_currency text, p_order_id_meta uuid, p_event text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  depot public.depots;
  delivery_id uuid;
  old_state text;
begin
  select * into o from public.orders where stripe_payment_intent_id = p_pi for update;
  if not found then
    return 'unknown_pi';
  end if;
  if o.id is distinct from p_order_id_meta or o.total_cents is distinct from p_amount
    or o.currency is distinct from p_currency then
    insert into private.order_events(order_id,actor,from_state,to_state,meta)
    values(o.id,'stripe',o.status::text || '/' || o.payment_status::text,
      o.status::text || '/' || o.payment_status::text,
      pg_catalog.jsonb_build_object('mismatch',true,'event',p_event));
    return 'mismatch';
  end if;
  if o.payment_status = 'paid' then
    return 'already_paid';
  end if;
  if o.payment_status in ('refund_pending','refunded','refund_failed') then
    return 'already_refunding';
  end if;
  old_state := o.status::text || '/' || o.payment_status::text;
  if o.status = 'cancelled' and o.payment_status in ('void_pending','voided') then
    update public.orders set payment_status = 'refund_pending' where id = o.id;
    insert into private.order_events(order_id,actor,from_state,to_state,meta)
    values(o.id,'stripe',old_state,'cancelled/refund_pending',
      pg_catalog.jsonb_build_object('event',p_event));
    return 'refund_required';
  end if;
  if o.status <> 'pending_payment' or o.payment_status <> 'unpaid' then
    return 'invalid_state';
  end if;
  select * into depot from public.depots order by id limit 1;
  if depot.id is null then
    raise exception 'missing_depot';
  end if;
  update public.orders set status = 'confirmed', payment_status = 'paid', paid_at = now()
  where id = o.id;
  insert into public.deliveries(
    order_id,customer_id,pickup_name,pickup_address,pickup_lat,pickup_lng,
    dropoff_address,dropoff_lat,dropoff_lng,customer_first_name,items_summary,notes
  )
  select o.id,o.customer_id,depot.name,depot.address,depot.lat,depot.lng,
    o.dropoff_address,o.dropoff_lat,o.dropoff_lng,
    coalesce(nullif(pg_catalog.split_part(p.full_name,' ',1),''),'Customer'),
    (select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('name',i.name_snapshot,'quantity',i.quantity) order by i.id
    ) from public.order_items i where i.order_id = o.id),o.notes
  from public.profiles p where p.id = o.customer_id returning id into delivery_id;
  perform private.assign_delivery(delivery_id);
  insert into private.order_events(order_id,actor,from_state,to_state,meta)
  values(o.id,'stripe',old_state,'confirmed/paid',pg_catalog.jsonb_build_object('event',p_event));
  return 'confirmed';
end $$;

-- Cancels an eligible order and chooses its payment action; service_role only.
create function public.srv_request_cancel(
  p_order uuid, p_actor uuid, p_reason text default 'customer'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  d public.deliveries;
  action text;
  old_state text;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or (p_actor is not null and o.customer_id <> p_actor) then
    raise exception 'not_found';
  end if;
  select * into d from public.deliveries where order_id = o.id for update;
  if o.status = 'delivered' or d.status in ('picked_up','delivered') then
    raise exception 'not_cancellable';
  end if;
  if o.status = 'cancelled' then
    action := case o.payment_status
      when 'void_pending' then 'void_pi' when 'refund_pending' then 'refund' else 'none' end;
  else
    old_state := o.status::text || '/' || o.payment_status::text;
    if o.payment_status = 'unpaid' then
      action := case when o.stripe_payment_intent_id is null then 'none' else 'void_pi' end;
    elsif o.payment_status = 'paid' then
      action := 'refund';
    else
      raise exception 'not_cancellable';
    end if;
    update public.orders set status = 'cancelled',
      payment_status = (case action when 'void_pi' then 'void_pending'
        when 'refund' then 'refund_pending' else 'voided' end)::public.payment_status,
      cancelled_at = now(), cancel_reason = p_reason where id = o.id returning * into o;
    update public.deliveries set status = 'cancelled', cancelled_at = now()
    where order_id = o.id and status in ('unassigned','assigned');
    insert into private.order_events(order_id,actor,from_state,to_state)
    values(o.id,coalesce(p_actor::text,'system'),old_state,
      o.status::text || '/' || o.payment_status::text);
  end if;
  return pg_catalog.jsonb_build_object('action',action,'order',pg_catalog.to_jsonb(o));
end $$;

-- Marks a pending void complete; service_role only.
create function public.srv_mark_voided(p_pi text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where stripe_payment_intent_id = p_pi for update;
  if found and o.payment_status = 'void_pending' then
    update public.orders set payment_status = 'voided' where id = o.id;
    insert into private.order_events(order_id,actor,from_state,to_state)
    values(o.id,'stripe','cancelled/void_pending','cancelled/voided');
  end if;
end $$;

-- Records the Stripe refund ID for the current attempt; service_role only.
create function public.srv_set_refund_id(p_order uuid, p_refund_id text, p_attempt int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if found and o.payment_status in ('refund_pending','refunded','refund_failed')
    and o.refund_attempt = p_attempt
    and (o.stripe_refund_id is null or o.stripe_refund_id = p_refund_id) then
    insert into private.refund_attempts(refund_id,order_id,attempt)
    values(p_refund_id,o.id,p_attempt) on conflict do nothing;
    update public.orders set stripe_refund_id = p_refund_id
    where id = o.id and stripe_refund_id is null;
    if found then
      insert into private.order_events(order_id,actor,from_state,to_state,meta)
      values(o.id,'system',o.status::text || '/' || o.payment_status::text,
        o.status::text || '/' || o.payment_status::text,
        pg_catalog.jsonb_build_object('refund_id',p_refund_id));
    end if;
  end if;
end $$;

-- Applies a Stripe refund status to its order; service_role only.
create function public.srv_mark_refund(p_pi text, p_refund_id text, p_status text, p_amount int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  new_status public.payment_status;
begin
  select * into o from public.orders where stripe_payment_intent_id = p_pi for update;
  if not found or o.payment_status not in ('refund_pending','refund_failed') then
    return;
  end if;
  if p_refund_id is not null and o.stripe_refund_id is not null
    and o.stripe_refund_id <> p_refund_id then
    return;
  end if;
  if p_refund_id is not null and exists(
    select 1 from private.refund_attempts
    where refund_id = p_refund_id and (order_id <> o.id or attempt <> o.refund_attempt)
  ) then
    return;
  end if;
  if p_refund_id is not null then
    insert into private.refund_attempts(refund_id,order_id,attempt)
    values(p_refund_id,o.id,o.refund_attempt) on conflict do nothing;
  end if;
  new_status := o.payment_status;
  if p_status = 'succeeded' and p_amount >= o.total_cents then
    new_status := 'refunded';
  elsif p_status in ('failed','canceled') and o.payment_status = 'refund_pending' then
    new_status := 'refund_failed';
  end if;
  update public.orders set payment_status = new_status,
    stripe_refund_id = coalesce(stripe_refund_id,p_refund_id),
    refunded_amount_cents = case when p_status = 'succeeded'
      then greatest(refunded_amount_cents,least(p_amount,total_cents))
      else refunded_amount_cents end
  where id = o.id;
  if new_status <> o.payment_status then
    insert into private.order_events(order_id,actor,from_state,to_state)
    values(o.id,'stripe',o.status::text || '/' || o.payment_status::text,
      o.status::text || '/' || new_status::text);
  end if;
end $$;

-- Retries an eligible failed refund; service_role only.
create function public.srv_bump_refund_attempt(p_order uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if found and o.payment_status = 'refund_failed' and o.refund_attempt < 2 then
    update public.orders set payment_status = 'refund_pending', refund_attempt = refund_attempt + 1,
      stripe_refund_id = null where id = o.id returning * into o;
    insert into private.order_events(order_id,actor,from_state,to_state,meta)
    values(o.id,'system','cancelled/refund_failed','cancelled/refund_pending',
      pg_catalog.jsonb_build_object('attempt',o.refund_attempt));
  end if;
  return o;
end $$;

-- Records a payment error and an audit event; service_role only.
create function public.srv_record_payment_error(p_pi text, p_error text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where stripe_payment_intent_id = p_pi for update;
  if found then
    update public.orders set last_payment_error = pg_catalog.left(p_error,500) where id = o.id;
    insert into private.order_events(order_id,actor,from_state,to_state,meta)
    values(o.id,'stripe',o.status::text || '/' || o.payment_status::text,
      o.status::text || '/' || o.payment_status::text,
      pg_catalog.jsonb_build_object('payment_error',true));
  end if;
end $$;

-- Starts or retrieves a Stripe event's processing state; service_role only.
create function public.srv_begin_stripe_event(p_id text, p_type text, p_pi text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  done boolean;
begin
  insert into private.stripe_events(id,type,payment_intent_id)
  values(p_id,p_type,p_pi) on conflict(id) do nothing;
  select processed_at is not null into done from private.stripe_events where id = p_id;
  return done;
end $$;

-- Records the outcome of Stripe event processing; service_role only.
create function public.srv_finish_stripe_event(p_id text, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.stripe_events
  set processed_at = case when p_error is null then now() else processed_at end,
    error = pg_catalog.left(p_error,500) where id = p_id;
end $$;

-- Claims orders requiring payment or delivery reconciliation; service_role only.
create function public.srv_reconcile_candidates() returns setof public.orders
language sql security definer set search_path = '' as $$
  with selected as materialized (
    select o.id from public.orders o left join private.reconcile_runs r on r.order_id = o.id
    where (r.attempted_at is null or r.attempted_at < now() - interval '4 minutes') and (
      (o.status = 'pending_payment' and o.created_at < now() - interval '30 minutes')
      or (o.payment_status = 'void_pending' and o.updated_at < now() - interval '1 minute')
      or o.payment_status = 'refund_pending'
      or (o.payment_status = 'refund_failed' and o.refund_attempt < 2)
      or (o.status = 'cancelled' and o.stripe_payment_intent_id is null and not exists(
        select 1 from private.orphan_sweeps s
        where s.order_id = o.id and s.swept_at > now() - interval '5 minutes'
      ))
      or (o.status = 'confirmed' and exists(
        select 1 from public.deliveries d where d.order_id = o.id and d.status = 'unassigned'
      )))
    order by r.attempted_at nulls first, o.updated_at, o.id
    for update of o skip locked limit 50
  ), touched as (
    insert into private.reconcile_runs(order_id,attempted_at) select id,now() from selected
    on conflict(order_id) do update set attempted_at = excluded.attempted_at returning order_id
  ) select o.* from public.orders o join touched t on t.order_id = o.id
$$;

-- Claims a matching orphan payment intent for a cancelled order; service_role only.
create function public.srv_claim_orphan_pi(
  p_order uuid, p_pi text, p_amount int, p_currency text, p_customer uuid
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'cancelled' or o.stripe_payment_intent_id is not null
    or o.total_cents <> p_amount or o.currency <> p_currency or o.customer_id <> p_customer then
    return false;
  end if;
  update public.orders set stripe_payment_intent_id = p_pi where id = o.id;
  insert into private.order_events(order_id,actor,from_state,to_state,meta)
  values(o.id,'system',o.status::text || '/' || o.payment_status::text,
    o.status::text || '/' || o.payment_status::text,
    pg_catalog.jsonb_build_object('orphan_pi_claimed',true));
  return true;
end $$;

-- Records an orphan payment intent sweep; service_role only.
create function public.srv_mark_orphan_swept(p_order uuid) returns void
language sql security definer set search_path = '' as $$
  insert into private.orphan_sweeps(order_id,swept_at) values(p_order,now())
  on conflict (order_id) do update set swept_at = excluded.swept_at
$$;

do $$
declare
  f record;
begin
  for f in
    select p.oid::pg_catalog.regprocedure as sig
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'srv\_%' escape '\'
      and p.proname in (
        'srv_create_pending_order','srv_attach_payment_intent','srv_confirm_payment',
        'srv_request_cancel','srv_mark_voided','srv_mark_refund','srv_set_refund_id',
        'srv_bump_refund_attempt','srv_record_payment_error','srv_begin_stripe_event',
        'srv_finish_stripe_event','srv_reconcile_candidates','srv_claim_orphan_pi',
        'srv_mark_orphan_swept'
      )
  loop
    execute pg_catalog.format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute pg_catalog.format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
