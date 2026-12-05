-- Drivers can't read orders, so copy the customer-facing order code onto the delivery.
-- That way the driver sees the same IS-XXXX code as the push notification and the customer.
alter table public.deliveries add column order_short_code text;

update public.deliveries d
set order_short_code = o.short_code
from public.orders o
where o.id = d.order_id;

alter table public.deliveries alter column order_short_code set not null;

create function private.set_delivery_order_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select o.short_code into new.order_short_code from public.orders o where o.id = new.order_id;
  return new;
end;
$$;

create trigger set_delivery_order_code before insert on public.deliveries
  for each row execute function private.set_delivery_order_code();
