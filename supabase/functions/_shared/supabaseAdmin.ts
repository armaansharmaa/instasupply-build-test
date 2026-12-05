import { createClient } from 'npm:@supabase/supabase-js@2';
import { env } from './env.ts';

export function adminClient() {
  const { url, serviceKey } = env();
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
