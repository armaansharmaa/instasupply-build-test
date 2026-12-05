type Delivery = {
  id: string;
  driver_id: string | null;
  status: string;
  dropoff_address: string;
  items_summary: { quantity: number }[];
};
type Outbox = {
  id: number;
  user_id: string;
  kind: 'new_delivery' | 'cancelled';
  delivery: Delivery;
  short_code: string;
  sent_tokens: string[];
};
type Receipt = { ticket_id: string; token: string; user_id: string };
type ExpoResult = { status: string; id?: string; details?: { error?: string } };
export type NotifyDeps = {
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
  tokens(user: string): Promise<string[]>;
  expo(path: 'send' | 'getReceipts', body: unknown): Promise<unknown>;
};
function equal(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && y.length > 0;
}
function reply(status: number, body: unknown) {
  return Response.json(body, { status });
}
export function notifyDriverHandler(deps: NotifyDeps, secret: string) {
  async function send(row: Outbox) {
    const d = row.delivery;
    if (
      d.driver_id !== row.user_id ||
      (row.kind === 'new_delivery' ? d.status !== 'assigned' : d.status !== 'cancelled')
    ) {
      await deps.rpc('srv_outbox_mark_skipped', { p_id: row.id });
      return;
    }
    const allTokens = await deps.tokens(row.user_id);
    const tokens = allTokens.filter((token) => !row.sent_tokens.includes(token));
    if (!allTokens.length) {
      await deps.rpc('srv_outbox_mark_failed', {
        p_id: row.id,
        p_error: 'no_tokens',
        p_no_tokens: true,
      });
      return;
    }
    const count = (d.items_summary ?? []).reduce((n, item) => n + item.quantity, 0);
    const payload = tokens.map((to) => ({
      to,
      title: row.kind === 'cancelled'
        ? `Order cancelled · ${row.short_code}`
        : `New delivery · ${row.short_code}`,
      body: row.kind === 'cancelled'
        ? "Don't pick this one up."
        : `${count} items → ${d.dropoff_address.split(',')[0].slice(0, 100)}`,
      data: { deliveryId: d.id, url: `instasupply://delivery/${d.id}` },
      channelId: 'deliveries',
      priority: 'high',
      sound: 'default',
      ttl: 3600,
    }));
    const tickets: { id: string; token: string }[] = [];
    let failed = false;
    for (let offset = 0; offset < payload.length; offset += 100) {
      const batch = payload.slice(offset, offset + 100);
      try {
        const response = await deps.expo('send', batch) as { data?: ExpoResult[] };
        if (!Array.isArray(response.data) || response.data.length !== batch.length) {
          failed = true;
          continue;
        }
        response.data.forEach((ticket, i) => {
          if (ticket.status === 'ok' && ticket.id) {
            tickets.push({ id: ticket.id, token: batch[i].to });
          } else failed = true;
        });
      } catch {
        failed = true;
      }
    }
    await deps.rpc('srv_outbox_mark_sent', {
      p_id: row.id,
      p_tickets: tickets,
      p_complete: !failed,
    });
  }
  async function receipts() {
    const rows = await deps.rpc('srv_outbox_pending_receipts', { p_limit: 100 }) as Receipt[];
    if (!rows.length) return;
    const result = await deps.expo('getReceipts', { ids: rows.map((r) => r.ticket_id) }) as {
      data?: Record<string, ExpoResult>;
    };
    for (const row of rows) {
      const receipt = result.data?.[row.ticket_id];
      if (!receipt) continue;
      const error = receipt.status === 'error'
        ? receipt.details?.error ?? 'expo_receipt_error'
        : null;
      if (error === 'DeviceNotRegistered') {
        await deps.rpc('srv_delete_push_token', { p_token: row.token, p_user: row.user_id });
      }
      await deps.rpc('srv_outbox_finish_receipt', {
        p_ticket: row.ticket_id,
        p_error: error === 'DeviceNotRegistered' ? null : error,
      });
    }
  }
  return async (req: Request): Promise<Response> => {
    if (!equal(req.headers.get('x-internal-secret') ?? '', secret)) {
      return reply(401, { error: 'unauthorized' });
    }
    if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
    let body: { outbox_id?: unknown; drain?: unknown };
    try {
      if (!req.body || Number(req.headers.get('content-length')) > 2048) throw new Error();
      const reader = req.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2048) {
          await reader.cancel();
          throw new Error();
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return reply(400, { error: 'invalid_body' });
    }
    if (
      !body || typeof body !== 'object' ||
      !(body.drain === true && body.outbox_id === undefined ||
        Number.isSafeInteger(body.outbox_id) && (body.outbox_id as number) > 0 &&
          body.drain === undefined)
    ) {
      return reply(400, { error: 'invalid_body' });
    }
    try {
      const rows = await deps.rpc('srv_outbox_claim', {
        p_limit: body.drain ? 100 : 1,
        p_id: body.outbox_id ?? null,
      }) as Outbox[];
      for (const row of rows) await send(row);
      if (body.drain) await receipts();
      return reply(200, { processed: rows.length });
    } catch {
      return reply(500, { error: 'processing_error' });
    }
  };
}
