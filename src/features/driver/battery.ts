import { create } from 'zustand';
import { getStatus, useBatteryStatus, type BatteryStatus } from '../../../modules/battery-guard';

const useBatteryDemo = create<{ enabled: boolean; toggle: () => void }>((set) => ({
  enabled: false,
  toggle: () => set((state) => ({ enabled: !state.enabled })),
}));
function override(status: BatteryStatus | undefined, enabled: boolean): BatteryStatus | undefined {
  return __DEV__ && enabled ? { level: 0.15, isLowPowerMode: false, isCharging: false } : status;
}
export function useDriverBattery() {
  const status = useBatteryStatus();
  const enabled = useBatteryDemo((state) => state.enabled);
  const toggle = useBatteryDemo((state) => state.toggle);
  return { status: override(status, enabled), toggleDemo: toggle };
}
export async function getDriverBattery() {
  return override(await getStatus(), useBatteryDemo.getState().enabled)!;
}
