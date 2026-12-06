create type public.user_role as enum ('customer', 'driver');
create type public.order_status as enum ('pending_payment', 'confirmed', 'delivered', 'cancelled');
create type public.payment_status as enum ('unpaid', 'paid', 'void_pending', 'voided', 'refund_pending', 'refunded', 'refund_failed');
create type public.delivery_status as enum ('unassigned', 'assigned', 'picked_up', 'delivered', 'cancelled');

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'customer',
  full_name text check (char_length(full_name) between 1 and 80),
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.driver_state (
  driver_id uuid primary key references public.profiles(id),
  is_online boolean not null default false,
  vehicle_label text,
  updated_at timestamptz not null default now()
);
create table public.depots (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  updated_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  description text,
  category text not null,
  unit_label text not null,
  price_cents integer not null check (price_cents between 1 and 1000000),
  tile_color text not null,
  icon text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Serialize generated codes until commit, so concurrent inserts also retry collisions.
create function private.generate_order_short_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  candidate text;
begin
  perform pg_catalog.pg_advisory_xact_lock(608421713257::bigint);
  for attempt in 1..1024 loop
    candidate := 'IS-';
    for i in 1..4 loop
      candidate := candidate || pg_catalog.substr(
        alphabet,
        1 + pg_catalog.floor(pg_catalog.random() * pg_catalog.length(alphabet))::integer, 1
      );
    end loop;
    if not exists (select 1 from public.orders where short_code = candidate) then
      return candidate;
    end if;
  end loop;
  raise exception 'unable to generate unique order short code' using errcode = '23505';
end;
$$;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  short_code text not null unique default private.generate_order_short_code(),
  customer_id uuid not null references public.profiles(id),
  status public.order_status not null default 'pending_payment',
  payment_status public.payment_status not null default 'unpaid',
  currency text not null default 'cad' check (currency = 'cad'),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  delivery_fee_cents integer not null check (delivery_fee_cents >= 0),
  tax_cents integer not null check (tax_cents >= 0),
  total_cents integer not null check (total_cents = subtotal_cents + delivery_fee_cents + tax_cents and total_cents between 50 and 1000000),
  dropoff_address text not null check (char_length(dropoff_address) between 5 and 200),
  dropoff_lat double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng double precision not null check (dropoff_lng between -180 and 180),
  notes text check (char_length(notes) <= 280),
  idempotency_key uuid not null,
  stripe_payment_intent_id text unique,
  stripe_refund_id text unique,
  refund_attempt integer not null default 0,
  refunded_amount_cents integer not null default 0,
  last_payment_error text,
  paid_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, idempotency_key)
);
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  name_snapshot text not null,
  unit_price_cents integer not null check (unit_price_cents between 1 and 1000000),
  quantity integer not null check (quantity between 1 and 99),
  line_total_cents integer generated always as (unit_price_cents * quantity) stored,
  updated_at timestamptz not null default now(),
  unique (order_id, product_id)
);
create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id),
  customer_id uuid not null references public.profiles(id),
  driver_id uuid references public.profiles(id),
  status public.delivery_status not null default 'unassigned',
  pickup_name text not null,
  pickup_address text not null,
  pickup_lat double precision not null check (pickup_lat between -90 and 90),
  pickup_lng double precision not null check (pickup_lng between -180 and 180),
  dropoff_address text not null,
  dropoff_lat double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng double precision not null check (dropoff_lng between -180 and 180),
  customer_first_name text not null,
  driver_first_name text,
  items_summary jsonb not null,
  notes text,
  assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deliveries_driver_status_idx on public.deliveries (driver_id, status);
create index deliveries_customer_idx on public.deliveries (customer_id);
create index deliveries_unassigned_idx on public.deliveries (created_at) where status = 'unassigned';
create unique index one_active_pickup on public.deliveries (driver_id) where status = 'picked_up';
create table public.driver_locations (
  delivery_id uuid primary key references public.deliveries(id) on delete cascade,
  driver_id uuid not null references public.profiles(id),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  heading double precision,
  speed_mps double precision,
  accuracy_m double precision,
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.push_tokens (
  token text primary key,
  device_token text,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);

create table private.verified_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table private.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  purpose text not null check (purpose in ('enroll', 'login')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  consumed_at timestamptz,
  updated_at timestamptz not null default now()
);
create table private.stripe_events (
  id text primary key,
  type text not null,
  payment_intent_id text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  updated_at timestamptz not null default now()
);
create table private.order_events (
  id bigserial primary key,
  order_id uuid not null references public.orders(id),
  actor text not null,
  from_state text,
  to_state text not null,
  meta jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table private.push_outbox (
  id bigserial primary key,
  delivery_id uuid not null references public.deliveries(id),
  user_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('new_delivery', 'cancelled')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  ticket_ids text[],
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (delivery_id, user_id, kind)
);
create table private.notification_log (
  id bigserial primary key,
  outbox_id bigint not null references private.push_outbox(id),
  ticket jsonb,
  receipt jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t record;
begin
  for t in select table_schema, table_name from information_schema.columns
           where column_name = 'updated_at'
             and table_schema in ('public', 'private')
             and (table_schema, table_name) in (
               ('public', 'profiles'), ('public', 'driver_state'), ('public', 'depots'),
               ('public', 'products'), ('public', 'orders'), ('public', 'order_items'),
               ('public', 'deliveries'), ('public', 'driver_locations'), ('public', 'push_tokens'),
               ('private', 'verified_sessions'), ('private', 'otp_challenges'),
               ('private', 'stripe_events'), ('private', 'order_events'),
               ('private', 'push_outbox'), ('private', 'notification_log'))
  loop
    execute pg_catalog.format(
      'create trigger set_updated_at before update on %I.%I for each row execute function private.set_updated_at()',
      t.table_schema, t.table_name
    );
  end loop;
end;
$$;

alter table public.profiles enable row level security;
alter table public.driver_state enable row level security;
alter table public.depots enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.deliveries enable row level security;
alter table public.driver_locations enable row level security;
alter table public.push_tokens enable row level security;
