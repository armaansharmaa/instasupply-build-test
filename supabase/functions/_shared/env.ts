function key(name: string, plural: string): string {
  const direct = Deno.env.get(name) ??
    Deno.env.get(name === 'SUPABASE_ANON_KEY' ? 'SUPABASE_PUBLISHABLE_KEY' : 'SUPABASE_SECRET_KEY');
  if (direct) return direct;
  const raw = Deno.env.get(plural);
  if (raw) {
    try {
      const keys = JSON.parse(raw);
      if (typeof keys.default === 'string' && keys.default) return keys.default;
    } catch { /* Invalid configuration is rejected below. */ }
  }
  throw new Error(`Missing ${name}`);
}

export function env() {
  const url = Deno.env.get('SUPABASE_URL');
  if (!url) throw new Error('Missing SUPABASE_URL');
  return {
    url,
    anonKey: key('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS'),
    serviceKey: key('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS'),
  };
}
