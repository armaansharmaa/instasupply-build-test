import { createContext, useContext } from 'react';
import type { QueryObserverResult } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import type { SessionStatus } from './api';
export const AuthContext = createContext<{
  session: Session | null;
  status: SessionStatus | null;
  refresh: () => Promise<QueryObserverResult<SessionStatus | null, Error>>;
}>({
  session: null,
  status: null,
  refresh: async () => {
    throw new Error('Auth provider unavailable');
  },
});
export function useAuth() {
  return useContext(AuthContext);
}
