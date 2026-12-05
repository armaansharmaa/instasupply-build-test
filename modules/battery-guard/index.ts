import BatteryGuard, { type BatteryStatus } from './src/BatteryGuardModule';

export type { BatteryStatus } from './src/BatteryGuardModule';
export { useBatteryStatus } from './src/useBatteryStatus';

export function getStatus(): Promise<BatteryStatus> {
  return BatteryGuard.getStatus();
}

export function addListener(
  eventName: 'onBatteryStatusChange',
  listener: (status: BatteryStatus) => void,
) {
  return BatteryGuard.addListener(eventName, listener);
}
