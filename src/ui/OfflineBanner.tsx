import { useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { Banner } from './Banner';

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(
    () =>
      NetInfo.addEventListener((state) =>
        setOffline(state.isConnected === false || state.isInternetReachable === false),
      ),
    [],
  );
  return offline ? <Banner message="You’re offline. Check your connection." /> : null;
}
