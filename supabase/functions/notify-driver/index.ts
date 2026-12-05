import { adminClient } from '../_shared/supabaseAdmin.ts';
import { type NotifyDeps, notifyDriverHandler } from './handler.ts';
const secret = Deno.env.get('INTERNAL_FUNCTION_SECRET');
if (!secret) throw new Error('Missing internal function secret');
const admin = adminClient();
const deps: NotifyDeps = {
  async rpc(name, args) {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw new Error('rpc_failed');
    return data;
  },
  async tokens(user) {
    const { data, error } = await admin.from('push_tokens').select('token').eq('user_id', user);
    if (error) throw new Error('tokens_failed');
    return data.map((row) => row.token);
  },
  async expo(path, body) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const response = await fetch(`https://exp.host/--/api/v2/push/${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('expo_http_error');
    return await response.json();
  },
};
Deno.serve(notifyDriverHandler(deps, secret));
