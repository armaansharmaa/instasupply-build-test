import { Platform } from 'react-native';
import { z } from 'zod';

const schema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.string().url(),
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().min(1),
});
const result = schema.safeParse({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY,
});
if (!result.success)
  throw new Error(
    `Missing or invalid app environment: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
  );
// Android emulator's loopback is the emulator, not the host running Supabase.
const url =
  __DEV__ && Platform.OS === 'android'
    ? result.data.EXPO_PUBLIC_SUPABASE_URL.replace('127.0.0.1', '10.0.2.2')
    : result.data.EXPO_PUBLIC_SUPABASE_URL;
export const env = { ...result.data, EXPO_PUBLIC_SUPABASE_URL: url };
