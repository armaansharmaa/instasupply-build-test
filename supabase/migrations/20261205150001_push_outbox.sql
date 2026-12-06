create table private.push_receipts (
  ticket_id text primary key,
  outbox_id bigint not null references private.push_outbox(id),
  token text not null,
  user_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now() + interval '2 minutes',
  checked_at timestamptz
);
revoke all on private.push_receipts from public,anon,authenticated;

-- Invokes the notification worker with Vault credentials; internal calls only.
create function private.kick_notify(p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  project_url text;
  secret text;
begin
  select decrypted_secret into project_url from vault.decrypted_secrets
  where name='project_url' limit 1;
  select decrypted_secret into secret from vault.decrypted_secrets
  where name='internal_function_secret' limit 1;
  if project_url is not null and secret is not null then
    perform net.http_post(
      url := pg_catalog.rtrim(project_url,'/') || '/functions/v1/notify-driver',
      headers := pg_catalog.jsonb_build_object('Content-Type','application/json',
        'x-internal-secret',secret),
      body := p_body
    );
  end if;
end $$;
revoke all on function private.kick_notify(jsonb) from public,anon,authenticated;

-- Enqueues delivery assignment and cancellation notifications; trigger calls only.
create function private.enqueue_delivery_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  outbox_id bigint;
  kind text;
  kinds text[] := '{}'::text[];
begin
  if tg_op = 'INSERT' then
    if new.driver_id is not null then
      kinds := pg_catalog.array_append(kinds, 'new_delivery');
    end if;
  else
    if new.driver_id is not null and new.driver_id is distinct from old.driver_id then
      kinds := pg_catalog.array_append(kinds, 'new_delivery');
    end if;
    if new.driver_id is not null and new.status='cancelled'
      and old.status is distinct from new.status then
      kinds := pg_catalog.array_append(kinds, 'cancelled');
    end if;
  end if;
  foreach kind in array kinds loop
    insert into private.push_outbox(delivery_id,user_id,kind)
    values(new.id,new.driver_id,kind) on conflict do nothing returning id into outbox_id;
    if outbox_id is not null then
      perform private.kick_notify(pg_catalog.jsonb_build_object('outbox_id',outbox_id));
    end if;
  end loop;
  return new;
end $$;
revoke all on function private.enqueue_delivery_push() from public,anon,authenticated;
create trigger enqueue_delivery_push after insert or update of driver_id, status
on public.deliveries for each row execute function private.enqueue_delivery_push();
select cron.schedule(
  'drain-push-outbox','* * * * *', $cron$select private.kick_notify('{"drain":true}'::jsonb)$cron$
);

-- Claims notification rows with a short lease to prevent concurrent sends; service_role only.
create function public.srv_outbox_claim(p_limit integer, p_id bigint default null)
returns setof jsonb language sql security definer set search_path = '' as $$
  with candidates as (
    select b.id from private.push_outbox b
    where b.status='pending' and b.next_attempt_at <= now() and (p_id is null or b.id=p_id)
    order by b.next_attempt_at,b.id
    for update skip locked limit least(greatest(coalesce(p_limit,1),1),100)
  ), claimed as (
    update private.push_outbox b set next_attempt_at=now()+interval '5 minutes'
    from candidates c where b.id=c.id returning b.*
  )
  select pg_catalog.to_jsonb(b) || pg_catalog.jsonb_build_object(
    'delivery',pg_catalog.to_jsonb(d), 'short_code',o.short_code,
    'sent_tokens',coalesce((
      select pg_catalog.jsonb_agg(r.token) from private.push_receipts r where r.outbox_id=b.id
    ), '[]'::jsonb)
  )
  from claimed b join public.deliveries d on d.id=b.delivery_id
  join public.orders o on o.id=d.order_id;
$$;

-- Records sent tickets and updates the notification's retry state; service_role only.
create function public.srv_outbox_mark_sent(
  p_id bigint, p_tickets jsonb, p_complete boolean default true
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b private.push_outbox;
  t jsonb;
begin
  select * into b from private.push_outbox where id=p_id and status='pending' for update;
  if not found then
    return;
  end if;
  for t in select value from pg_catalog.jsonb_array_elements(p_tickets) loop
    insert into private.push_receipts(ticket_id,outbox_id,token,user_id)
    values(t->>'id',p_id,t->>'token',b.user_id) on conflict do nothing;
  end loop;
  update private.push_outbox set
    status=case when p_complete then 'sent' when attempts+1>=5 then 'failed' else 'pending' end,
    attempts=attempts+case when p_complete then 0 else 1 end,
    next_attempt_at=case when p_complete then next_attempt_at else now()+pg_catalog.make_interval(
      secs => least(3600,30 * pg_catalog.power(2,least(attempts,7))::integer)
    ) end,
    ticket_ids=array(select r.ticket_id from private.push_receipts r where r.outbox_id=p_id),
    last_error=case when p_complete then null else 'expo_send_error' end where id=p_id;
end $$;

-- Records a notification failure and schedules a retry; service_role only.
create function public.srv_outbox_mark_failed(
  p_id bigint, p_error text, p_no_tokens boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.push_outbox set attempts=attempts+1,
    status=case when not p_no_tokens and attempts+1>=5 then 'failed' else 'pending' end,
    next_attempt_at=now() + pg_catalog.make_interval(
      secs => least(3600,30 * pg_catalog.power(2,least(attempts,7))::integer)
    ),
    last_error=pg_catalog.left(p_error,500) where id=p_id and status='pending';
end $$;

-- Marks a pending notification skipped; service_role only.
create function public.srv_outbox_mark_skipped(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update private.push_outbox set status='skipped' where id=p_id and status='pending';
$$;

-- Claims pending push receipts for checking; service_role only.
create function public.srv_outbox_pending_receipts(p_limit integer) returns setof jsonb
language sql security definer set search_path = '' as $$
  with candidates as (
    select r.ticket_id from private.push_receipts r
    where r.checked_at is null and r.next_attempt_at<=now()
    order by r.next_attempt_at
    for update skip locked limit least(greatest(coalesce(p_limit,1),1),100)
  ),
  claimed as (
    update private.push_receipts r set next_attempt_at=now()+interval '5 minutes'
    from candidates c where r.ticket_id=c.ticket_id returning r.*
  )
  select pg_catalog.to_jsonb(claimed) from claimed;
$$;

-- Finishes a receipt check and records any error; service_role only.
create function public.srv_outbox_finish_receipt(p_ticket text, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  outbox bigint;
begin
  update private.push_receipts set checked_at=now()
  where ticket_id=p_ticket and checked_at is null returning outbox_id into outbox;
  if outbox is not null then
    insert into private.notification_log(outbox_id,receipt,error)
    values(outbox,pg_catalog.jsonb_build_object('ticket_id',p_ticket),pg_catalog.left(p_error,500));
    if p_error is not null then
      update private.push_outbox set status='failed',last_error=pg_catalog.left(p_error,500)
      where id=outbox;
    end if;
  end if;
end $$;

-- Deletes a push token for its owner; service_role only.
create function public.srv_delete_push_token(p_token text, p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token=p_token and user_id=p_user;
$$;
revoke all on function
  public.srv_outbox_claim(integer,bigint), public.srv_outbox_mark_sent(bigint,jsonb,boolean),
  public.srv_outbox_mark_failed(bigint,text,boolean), public.srv_outbox_mark_skipped(bigint),
  public.srv_outbox_pending_receipts(integer), public.srv_outbox_finish_receipt(text,text),
  public.srv_delete_push_token(text,uuid)
from public,anon,authenticated;
grant execute on function
  public.srv_outbox_claim(integer,bigint), public.srv_outbox_mark_sent(bigint,jsonb,boolean),
  public.srv_outbox_mark_failed(bigint,text,boolean), public.srv_outbox_mark_skipped(bigint),
  public.srv_outbox_pending_receipts(integer), public.srv_outbox_finish_receipt(text,text),
  public.srv_delete_push_token(text,uuid)
to service_role;
