import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type { Database } from '../../lib/database.types';

export type Product = Database['public']['Tables']['products']['Row'];
export type Order = Database['public']['Tables']['orders']['Row'];
export type OrderItem = Database['public']['Tables']['order_items']['Row'];
export type Delivery = Database['public']['Tables']['deliveries']['Row'];
export type OrderInput = {
  items: { product_id: string; quantity: number }[];
  dropoff: { address: string; lat: number; lng: number };
  notes?: string;
};
export type PaymentOrder = {
  order_id: string;
  short_code: string;
  client_secret: string;
  amount: number;
  currency: 'cad';
};
const messages: Record<string, string> = {
  invalid_body: 'Please check your order details and try again.',
  unauthorized: 'Your session has ended. Please sign in again.',
  forbidden: 'You do not have permission to do that.',
  not_found: 'We could not find this order.',
  order_not_payable: 'This order can no longer be paid for.',
  not_cancellable: 'Your order is already on its way and can no longer be cancelled.',
  empty_cart: 'Add an item before checking out.',
  unknown_product: 'An item is no longer available. Refresh your cart.',
  inactive_product: 'An item is no longer available. Refresh your cart.',
  invalid_quantity: 'Please check the quantities in your cart.',
  duplicate_product: 'Please refresh your cart and try again.',
  too_many_lines: 'Your cart can contain at most 20 different items.',
  total_too_high: 'Your order total is too high.',
  total_too_low: 'Your order total is too low.',
  too_many_pending: 'You have too many pending orders. Complete or cancel one first.',
  payment_provider_error: 'The payment provider is unavailable. Please try again.',
};
export class OrderError extends Error {
  constructor(public code: string) {
    super(messages[code] ?? 'Something went wrong. Please check your connection and try again.');
  }
}
async function invoke<T>(name: string, body: object, headers?: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body, headers });
  if (error) {
    let code = 'unknown';
    try {
      if (error.context instanceof Response)
        code = (await error.context.json())?.error?.code ?? code;
    } catch {
      /* Use generic copy for malformed responses. */
    }
    throw new OrderError(code);
  }
  if (!data) throw new OrderError('unknown');
  return data;
}
export function createOrder(key: string, input: OrderInput) {
  return invoke<PaymentOrder>('create-order', input, { 'Idempotency-Key': key });
}
export function cancelOrder(id: string) {
  return invoke<{ order: Pick<Order, 'id' | 'status' | 'payment_status'>; action: string }>(
    'cancel-order',
    { order_id: id },
  );
}
export async function saveOrderAttempt(id: string, key: string, input: OrderInput) {
  await AsyncStorage.setItem(`instasupply-order-attempt:${id}`, JSON.stringify({ key, input }));
}
export async function getOrderAttempt(
  id: string,
): Promise<{ key: string; input: OrderInput } | null> {
  const value = await AsyncStorage.getItem(`instasupply-order-attempt:${id}`);
  if (!value) return null;
  try {
    return JSON.parse(value) as { key: string; input: OrderInput };
  } catch {
    return null;
  }
}
export async function fetchProducts(): Promise<Product[]> {
  const { data, error } = await supabase.from('products').select('*').order('sort_order');
  if (error) throw error;
  return data;
}
export async function fetchOrder(id: string) {
  const [order, items, delivery] = await Promise.all([
    supabase.from('orders').select('*').eq('id', id).single(),
    supabase.from('order_items').select('*').eq('order_id', id),
    supabase.from('deliveries').select('*').eq('order_id', id).maybeSingle(),
  ]);
  if (order.error) throw order.error;
  if (items.error) throw items.error;
  if (delivery.error) throw delivery.error;
  return { order: order.data, items: items.data, delivery: delivery.data };
}
export async function fetchOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(quantity), deliveries(status, assigned_at, picked_up_at, delivered_at)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}
