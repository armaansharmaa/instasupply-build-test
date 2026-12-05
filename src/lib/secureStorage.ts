import 'react-native-get-random-values';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as aes from 'aes-js';

const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const keyPromises = new Map<string, Promise<Uint8Array>>();
function getKey(name: string): Promise<Uint8Array> {
  const existing = keyPromises.get(name);
  if (existing) return existing;
  const promise = (async () => {
    const stored = await SecureStore.getItemAsync(name, options);
    if (stored) return aes.utils.hex.toBytes(stored);
    const key = crypto.getRandomValues(new Uint8Array(32));
    await SecureStore.setItemAsync(name, aes.utils.hex.fromBytes(key), options);
    return key;
  })();
  keyPromises.set(name, promise);
  void promise.catch(() => keyPromises.delete(name));
  return promise;
}
function secureKey(key: string) {
  return `secure_${key.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

export const LargeSecureStore = {
  async getItem(key: string): Promise<string | null> {
    const value = await AsyncStorage.getItem(key);
    if (value === null) return null;
    const bytes = aes.utils.hex.toBytes(value);
    if (bytes.length < 16) throw new Error('Invalid encrypted session');
    const secret = await getKey(secureKey(key));
    const ctr = new aes.ModeOfOperation.ctr(secret, new aes.Counter(bytes.slice(0, 16)));
    return aes.utils.utf8.fromBytes(ctr.decrypt(bytes.slice(16)));
  },
  async setItem(key: string, value: string): Promise<void> {
    const secret = await getKey(secureKey(key));
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const ctr = new aes.ModeOfOperation.ctr(secret, new aes.Counter(iv));
    const encrypted = ctr.encrypt(aes.utils.utf8.toBytes(value));
    await AsyncStorage.setItem(
      key,
      aes.utils.hex.fromBytes(Uint8Array.from([...iv, ...encrypted])),
    );
  },
  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
  },
};
