import { Pressable, StyleSheet } from 'react-native';
import { Text, theme } from '../../ui';
import { useDriverBattery } from './battery';

export function BatteryChip() {
  const { status, toggleDemo } = useDriverBattery();
  const level = status?.level ?? null;
  const color =
    level === null
      ? theme.colors.muted
      : level < 0.2
        ? theme.colors.red
        : level < 0.3
          ? '#926600'
          : theme.colors.green[700];
  return (
    <Pressable
      accessibilityLabel={
        level === null ? 'Battery unknown' : `Battery ${Math.round(level * 100)} percent`
      }
      onLongPress={__DEV__ ? toggleDemo : undefined}
      style={styles.chip}
    >
      <Text variant="small" style={{ color }}>
        Battery {level === null ? '—' : `${Math.round(level * 100)} %`}
      </Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
  },
});
