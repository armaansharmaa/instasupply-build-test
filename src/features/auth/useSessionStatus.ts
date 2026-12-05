import { useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type { SessionStatus } from './api';

function sessionId(session: Session | null) {
  if (!session) return null;
  try {
    return (
      (
        JSON.parse(
          atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')),
        ) as { session_id?: string }
      ).session_id ?? session.access_token
    );
  } catch {
    return session.access_token;
  }
}
export function useSessionStatus(session: Session | null) {
  return useQuery({
    queryKey: ['session-status', sessionId(session)],
    enabled: !!session,
    queryFn: async (): Promise<SessionStatus | null> => {
      const { data, error } = await supabase.rpc('session_status');
      if (error) throw error;
      if (data === null) return null;
      const status = data as SessionStatus;
      if (
        !['customer', 'driver'].includes(status.role) ||
        typeof status.phone_confirmed !== 'boolean' ||
        typeof status.verified !== 'boolean'
      )
        throw new Error('Invalid session status');
      return status;
    },
  });
}
