import {
  removePushRegistration,
  resumePushRegistration,
  suspendPushRegistration,
} from '../notifications/pushTokens';
import { useCart } from '../cart/store';
import { stopTracking } from '../tracking/locationTask';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useChallenge } from './challengeStore';

export async function signOut() {
  suspendPushRegistration();
  let signedOut = false;
  try {
    try {
      await stopTracking();
    } catch (error) {
      console.warn('[auth] could not stop tracking', error);
    }
    try {
      await removePushRegistration();
    } catch {
      console.warn('[auth] could not unregister push token');
    }
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    signedOut = true;
  } finally {
    if (!signedOut) resumePushRegistration();
    useChallenge.getState().clear();
    useCart.getState().clear();
    queryClient.clear();
  }
}
