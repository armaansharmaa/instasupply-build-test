import { env } from './env.ts';
import { type Dependencies } from './otp.ts';
import { adminClient } from './supabaseAdmin.ts';

export function dependencies(): Dependencies {
  const { url, anonKey } = env();
  const admin = adminClient();
  return {
    now: Date.now,
    async getUser(jwt) {
      const { data, error } = await admin.auth.getUser(jwt);
      return error ? null : data.user;
    },
    async rpc(name, args) {
      const { data, error } = await admin.rpc(name, args);
      if (error) throw new Error(error.message);
      return data;
    },
    async auth(path, method, data, jwt) {
      const response = await fetch(`${url}/auth/v1${path}`, {
        method,
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${jwt ?? anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });
      const text = await response.text();
      let result: Record<string, unknown> = {};
      try {
        if (text) result = JSON.parse(text);
      } catch { /* Status is handled by the caller. */ }
      return { status: response.status, data: result };
    },
  };
}
