import type { PostgrestError } from '@supabase/supabase-js';
import type { Database, Json } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';

export type Delivery = Database['public']['Tables']['deliveries']['Row'];
export type DriverState = Database['public']['Tables']['driver_state']['Row'];

type RpcResult<T> = PromiseLike<{ data: T | null; error: PostgrestError | null }>;
type DriverRpc = {
  (name: 'set_driver_online', args: { p_online: boolean }): RpcResult<DriverState>;
  (
    name: 'driver_advance_delivery',
    args: { p_delivery: string; p_to: 'picked_up' | 'delivered' },
  ): RpcResult<Delivery>;
  (
    name: 'register_push_token',
    args: { p_token: string; p_platform: string; p_device_token: string | null },
  ): RpcResult<unknown>;
  (name: 'unregister_push_token', args: { p_token: string }): RpcResult<unknown>;
};
const rpc = supabase.rpc.bind(supabase) as unknown as DriverRpc;

const messages: Record<string, string> = {
  not_found: 'This delivery is no longer available.',
  invalid_transition: 'This delivery has already changed. Refresh and try again.',
  finish_current_delivery: 'Finish your current delivery first',
  delivery_cancelled: 'The customer cancelled this delivery. Do not pick up.',
};
export function friendlyError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  return messages[code] ?? 'Something went wrong. Please try again.';
}
export async function setDriverOnline(online: boolean) {
  const { data, error } = await rpc('set_driver_online', { p_online: online });
  if (error) throw error;
  return data;
}
export async function advanceDelivery(id: string, to: 'picked_up' | 'delivered') {
  const { data, error } = await rpc('driver_advance_delivery', { p_delivery: id, p_to: to });
  if (error) throw error;
  return data;
}
export async function registerPushToken(
  token: string,
  platform: string,
  deviceToken: string | null,
) {
  const { error } = await rpc('register_push_token', {
    p_token: token,
    p_platform: platform,
    p_device_token: deviceToken,
  });
  if (error) throw error;
}
export async function unregisterPushToken(token: string) {
  const { error } = await rpc('unregister_push_token', { p_token: token });
  if (error) throw error;
}
export function deliveryItems(summary: Json): { name: string; quantity: number }[] {
  if (!Array.isArray(summary)) return [];
  return summary.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    if (typeof item.name !== 'string' || typeof item.quantity !== 'number') return [];
    return [{ name: item.name, quantity: item.quantity }];
  });
}
