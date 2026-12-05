import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { useChallenge } from './challengeStore';

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let mounted = true;
    let received = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT') useChallenge.getState().clear();
      received = true;
      if (mounted) {
        setSession(next);
        setLoading(false);
      }
    });
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted && !received) {
          setSession(data.session);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted && !received) setLoading(false);
      });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);
  return { session, loading };
}
