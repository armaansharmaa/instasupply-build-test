import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import BatteryGuard, { type BatteryStatus } from './BatteryGuardModule';

/** Current battery status; `undefined` until the first native read resolves. */
export function useBatteryStatus(): BatteryStatus | undefined {
  const [status, setStatus] = useState<BatteryStatus>();

  useEffect(() => {
    let active = true;
    // Bumped by every event so a slower getStatus() can't overwrite a newer value.
    let version = 0;

    const refresh = () => {
      const requestedAt = version;
      BatteryGuard.getStatus()
        .then((next) => {
          if (active && requestedAt === version) setStatus(next);
        })
        .catch(() => {});
    };

    const subscription = BatteryGuard.addListener('onBatteryStatusChange', (next) => {
      version += 1;
      if (active) setStatus(next);
    });
    // Changes can be missed while JS is suspended in the background, so re-read on resume.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    refresh();

    return () => {
      active = false;
      subscription.remove();
      appState.remove();
    };
  }, []);

  return status;
}
