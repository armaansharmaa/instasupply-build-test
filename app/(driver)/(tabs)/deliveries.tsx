// Temporary push and background-location spike; replace with the auth gate and real UI.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useBatteryStatus } from '../../../modules/battery-guard';
import { registerForPush } from '../../../src/features/notifications/register';
import {
  LAST_FIX_KEY,
  requestTrackingPermissions,
  startTracking,
  stopTracking,
  type TrackingFix,
} from '../../../src/features/tracking/locationTask';

export default function Index() {
  const battery = useBatteryStatus();
  const [token, setToken] = useState<string | null>(null);
  const [fix, setFix] = useState<TrackingFix | null>(null);
  const [status, setStatus] = useState('Ready');

  useEffect(() => {
    let active = true;
    registerForPush().then(({ expoToken }) => {
      if (active) setToken(expoToken);
    });
    const refresh = async () => {
      try {
        const stored = await AsyncStorage.getItem(LAST_FIX_KEY);
        if (active && stored) setFix(JSON.parse(stored) as TrackingFix);
      } catch (error) {
        console.warn('[tracking] could not read fix:', error);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const run = async (action: () => Promise<string>) => {
    try {
      setStatus(await action());
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
      console.warn('[spike] action failed:', error);
    }
  };
  const level =
    battery === undefined
      ? '…'
      : battery.level === null
        ? '—'
        : `${Math.round(battery.level * 100)} %`;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>InstaSupply spike</Text>
      <Text>Battery {level}</Text>
      {battery && (
        <Text>
          {battery.isCharging ? 'Charging' : 'Not charging'}
          {battery.isLowPowerMode ? ' · Low power mode' : ''}
        </Text>
      )}
      <Text>Expo push token:</Text>
      <Text selectable>{token ?? 'Unavailable or registering…'}</Text>
      <Button
        title="Request location permissions"
        onPress={() =>
          void run(async () => {
            const permissions = await requestTrackingPermissions();
            return `Location: foreground ${permissions.foreground.status}, background ${permissions.background?.status ?? 'not requested'}`;
          })
        }
      />
      <Button
        title="Start tracking"
        onPress={() =>
          void run(async () => {
            await startTracking('IS-TEST');
            return 'Tracking started';
          })
        }
      />
      <Button
        title="Stop tracking"
        onPress={() =>
          void run(async () => {
            await stopTracking();
            return 'Tracking stopped';
          })
        }
      />
      <Text>{status}</Text>
      <View style={styles.fix}>
        <Text>Last background fix:</Text>
        <Text selectable>{fix ? JSON.stringify(fix, null, 2) : 'No fix yet'}</Text>
        {fix && (
          <Text>
            Time: {new Date(fix.timestamp).toISOString()} · AppState: {fix.receivedAppState}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20 },
  title: { fontSize: 20, fontWeight: '600' },
  fix: { alignSelf: 'stretch', gap: 4 },
});
