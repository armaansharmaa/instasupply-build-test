import { useCart } from '../cart/store';
import { stopTracking } from '../tracking/locationTask';
import { queryClient } from '../../lib/queryClient';
import { supabase } from '../../lib/supabase';
import { useChallenge } from './challengeStore';

export async function signOut() {
  try {
    try {
      await stopTracking();
    } catch (error) {
      console.warn('[auth] could not stop tracking', error);
    }
    // TODO: unregister the push token while the verified session is still valid.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  } finally {
    useChallenge.getState().clear();
    useCart.getState().clear();
    queryClient.clear();
  }
}
