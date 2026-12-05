import { StyleSheet, Text, View } from 'react-native';

import { useBatteryStatus } from '../modules/battery-guard';

// Placeholder until the auth gate lands; doubles as a smoke test for battery-guard.
export default function Index() {
  const battery = useBatteryStatus();

  const level =
    battery === undefined ? '…' : battery.level === null ? '—' : `${Math.round(battery.level * 100)} %`;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>InstaSupply</Text>
      <Text>Battery {level}</Text>
      {battery && (
        <Text>
          {battery.isCharging ? 'Charging' : 'Not charging'}
          {battery.isLowPowerMode ? ' · Low power mode' : ''}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
  },
});
