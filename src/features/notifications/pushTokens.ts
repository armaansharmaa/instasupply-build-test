import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerPushToken, unregisterPushToken } from '../driver/api';
import { supabase } from '../../lib/supabase';

const TOKEN_KEY = 'push:registeredToken';
let generation = 0;
let suspended = false;
let pending: Promise<void> = Promise.resolve();

export function resumePushRegistration() {
  suspended = false;
}
export function suspendPushRegistration() {
  suspended = true;
  generation += 1;
}
export function registrationGeneration() {
  return generation;
}
export function savePushRegistration(
  uid: string,
  version: number,
  token: string,
  platform: string,
  deviceToken: string | null,
  active: () => boolean,
) {
  const operation = pending.then(async () => {
    if (suspended || version !== generation || !active()) return;
    const { data } = await supabase.auth.getSession();
    if (suspended || version !== generation || !active() || data.session?.user.id !== uid) return;
    const previous = await AsyncStorage.getItem(TOKEN_KEY);
    if (suspended || version !== generation || !active()) return;
    await registerPushToken(token, platform, deviceToken);
    await AsyncStorage.setItem(TOKEN_KEY, token);
    if (previous && previous !== token) await unregisterPushToken(previous);
  });
  pending = operation.catch(() => {});
  return operation;
}
export async function removePushRegistration() {
  await pending;
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) await unregisterPushToken(token);
  await AsyncStorage.removeItem(TOKEN_KEY);
}
