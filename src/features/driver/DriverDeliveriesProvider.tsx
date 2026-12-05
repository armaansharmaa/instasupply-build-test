import { createContext, useContext, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useDriverDeliveries } from './useDriverDeliveries';

const LiveDeliveriesContext = createContext<{ live: boolean; newIds: Set<string> }>({
  live: false,
  newIds: new Set(),
});
export function DriverDeliveriesProvider({ children }: { children: ReactNode }) {
  const uid = useAuth().session?.user.id;
  const { live, newIds } = useDriverDeliveries(uid, true);
  return (
    <LiveDeliveriesContext.Provider value={{ live, newIds }}>
      {children}
    </LiveDeliveriesContext.Provider>
  );
}
export function useLiveDeliveries() {
  return useContext(LiveDeliveriesContext);
}
