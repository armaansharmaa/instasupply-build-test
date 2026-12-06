-- Creates an idempotent pending order from a validated cart; service_role only.
create or replace function public.srv_create_pending_order(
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
  seen uuid[] := array[]::uuid[];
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

