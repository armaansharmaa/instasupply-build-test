import { assertEquals, assertStringIncludes } from '@std/assert';
import { type NotifyDeps, notifyDriverHandler } from '../notify-driver/handler.ts';
function fixture() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const row = {
    id: 1,
    user_id: 'driver',
    kind: 'new_delivery',
    short_code: 'IS-ABCD',
    sent_tokens: [] as string[],
    delivery: {
      id: 'delivery',
      driver_id: 'driver',
      status: 'assigned',
      dropoff_address: '100 King St W, Toronto',
      items_summary: [{ quantity: 2 }],
    },
  };
  let tokens = ['ExpoPushToken[abc]'];
  let result: unknown = { data: [{ status: 'ok', id: 'ticket' }] };
  let receipts: unknown[] = [];
  const deps: NotifyDeps = {
    rpc(name, args) {
      calls.push({ name, args });
      if (name === 'srv_outbox_claim') return Promise.resolve([row]);
      if (name === 'srv_outbox_pending_receipts') return Promise.resolve(receipts);
      return Promise.resolve(null);
    },
    tokens() {
      return Promise.resolve(tokens);
    },
    expo(_path, body) {
      calls.push({ name: 'expo', args: { body } });
      return Promise.resolve(result);
    },
  };
  return {
    calls,
    row,
    setTokens: (x: string[]) => tokens = x,
    setResult: (x: unknown) => result = x,
    setReceipts: (x: unknown[]) => receipts = x,
    handler: notifyDriverHandler(deps, 'test-secret'),
  };
}
function request(body: unknown, secret = 'test-secret') {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'x-internal-secret': secret },
    body: JSON.stringify(body),
  });
}
Deno.test('requires internal secret', async () => {
  const f = fixture();
  assertEquals((await f.handler(request({ drain: true }, 'wrong'))).status, 401);
  assertEquals(f.calls.length, 0);
});
Deno.test('skips stale assignment', async () => {
  const f = fixture();
  f.row.delivery.driver_id = 'other';
  assertEquals((await f.handler(request({ outbox_id: 1 }))).status, 200);
  assertEquals(f.calls.map((c) => c.name), ['srv_outbox_claim', 'srv_outbox_mark_skipped']);
});
Deno.test('no tokens backs off without failing', async () => {
  const f = fixture();
  f.setTokens([]);
  await f.handler(request({ outbox_id: 1 }));
  assertEquals(f.calls[1], {
    name: 'srv_outbox_mark_failed',
    args: { p_id: 1, p_error: 'no_tokens', p_no_tokens: true },
  });
});
Deno.test('ticket errors retry and successful ticket is recorded', async () => {
  const f = fixture();
  f.setResult({ data: [{ status: 'error' }] });
  await f.handler(request({ outbox_id: 1 }));
  assertEquals(f.calls.at(-1)?.args.p_complete, false);
  const g = fixture();
  await g.handler(request({ outbox_id: 1 }));
  assertEquals(g.calls.at(-1)?.name, 'srv_outbox_mark_sent');
  assertStringIncludes(JSON.stringify(g.calls[1].args.body), 'New delivery · IS-ABCD');
});
Deno.test('receipt DeviceNotRegistered deletes owned token', async () => {
  const f = fixture();
  f.row.delivery.driver_id = 'other';
  f.setReceipts([{ ticket_id: 't', token: 'ExpoPushToken[abc]', user_id: 'driver' }]);
  f.setResult({ data: { t: { status: 'error', details: { error: 'DeviceNotRegistered' } } } });
  await f.handler(request({ drain: true }));
  assertEquals(f.calls.at(-2), {
    name: 'srv_delete_push_token',
    args: { p_token: 'ExpoPushToken[abc]', p_user: 'driver' },
  });
  assertEquals(f.calls.at(-1), {
    name: 'srv_outbox_finish_receipt',
    args: { p_ticket: 't', p_error: null },
  });
});
Deno.test('cancelled push uses cancellation message', async () => {
  const f = fixture();
  f.row.kind = 'cancelled';
  f.row.delivery.status = 'cancelled';
  await f.handler(request({ outbox_id: 1 }));
  assertStringIncludes(JSON.stringify(f.calls[1].args.body), 'Order cancelled · IS-ABCD');
});
Deno.test('partial ticket failures preserve successes and do not resend them', async () => {
  const f = fixture();
  f.setTokens(['ExpoPushToken[a]', 'ExpoPushToken[b]']);
  f.setResult({ data: [{ status: 'ok', id: 'a-ticket' }, { status: 'error' }] });
  await f.handler(request({ outbox_id: 1 }));
  assertEquals(f.calls.at(-1), {
    name: 'srv_outbox_mark_sent',
    args: {
      p_id: 1,
      p_tickets: [{ id: 'a-ticket', token: 'ExpoPushToken[a]' }],
      p_complete: false,
    },
  });
  f.row.sent_tokens = ['ExpoPushToken[a]'];
  f.setResult({ data: [{ status: 'ok', id: 'b-ticket' }] });
  await f.handler(request({ outbox_id: 1 }));
  const payload = f.calls.filter((c) => c.name === 'expo').at(-1)?.args.body as { to: string }[];
  assertEquals(payload.map((p) => p.to), ['ExpoPushToken[b]']);
});
Deno.test('receipt failures mark the outbox failed', async () => {
  const f = fixture();
  f.row.delivery.driver_id = 'other';
  f.setReceipts([{ ticket_id: 't', token: 'ExpoPushToken[abc]', user_id: 'driver' }]);
  f.setResult({ data: { t: { status: 'error', details: { error: 'MessageTooBig' } } } });
  await f.handler(request({ drain: true }));
  assertEquals(f.calls.at(-1), {
    name: 'srv_outbox_finish_receipt',
    args: { p_ticket: 't', p_error: 'MessageTooBig' },
  });
});

Deno.test('rejects oversized streamed internal requests', async () => {
  const { handler } = fixture();
  const response = await handler(
    new Request('http://localhost', {
      method: 'POST',
      headers: { 'x-internal-secret': 'test-secret' },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(2049));
          controller.close();
        },
      }),
    }),
  );
  assertEquals(response.status, 400);
});
