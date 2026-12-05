import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Button, Sheet, Text } from '../../ui';
import { getDriverBattery } from './battery';

export function useBatteryWarning(id: string) {
  const [warning, setWarning] = useState<{ level: number; lowPower: boolean } | null>(null);
  const resolve = useRef<((proceed: boolean) => void) | null>(null);
  useEffect(
    () => () => {
      resolve.current?.(false);
      resolve.current = null;
    },
    [],
  );
  const check = async () => {
    const status = await getDriverBattery();
    if (status.level === null || (status.level >= 0.2 && !status.isLowPowerMode)) return true;
    const key = `battery:warning:${id}`;
    const previous = await AsyncStorage.getItem(key).catch(() => null);
    if (previous !== null && status.level > Number(previous) - 0.05 + 0.00001) return true;
    await AsyncStorage.setItem(key, String(status.level)).catch(() => {});
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setWarning({ level: status.level, lowPower: status.isLowPowerMode });
    return new Promise<boolean>((done) => {
      resolve.current = done;
    });
  };
  const finish = (proceed: boolean) => {
    setWarning(null);
    resolve.current?.(proceed);
    resolve.current = null;
  };
  const sheet = (
    <Sheet open={!!warning} onClose={() => finish(false)}>
      <Text variant="heading">
        {warning?.lowPower
          ? 'Low Power Mode is on'
          : `Battery at ${Math.round((warning?.level ?? 0) * 100)} %`}
      </Text>
      <Text>Live tracking may stop before you arrive. Plug in before starting.</Text>
      {warning?.lowPower && <Text>Low Power Mode can pause location updates.</Text>}
      <Button title="Continue anyway" onPress={() => finish(true)} />
      <Button title="Cancel" variant="secondary" onPress={() => finish(false)} />
    </Sheet>
  );
  return { check, sheet };
}
