import { NativeModule, requireNativeModule } from 'expo';

export type BatteryStatus = {
  /** 0..1, or null when the OS can't report it (e.g. the iOS simulator). */
  level: number | null;
  isLowPowerMode: boolean;
  isCharging: boolean;
};

export type BatteryGuardModuleEvents = {
  onBatteryStatusChange: (status: BatteryStatus) => void;
};

declare class BatteryGuardNativeModule extends NativeModule<BatteryGuardModuleEvents> {
  getStatus(): Promise<BatteryStatus>;
}

export default requireNativeModule<BatteryGuardNativeModule>('BatteryGuard');
