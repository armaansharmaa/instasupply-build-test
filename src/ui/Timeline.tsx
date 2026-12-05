import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

export function Timeline({ steps }: { steps: { label: string; date: string | null }[] }) {
  return (
    <View>
      {steps.map((step, index) => (
        <View key={step.label} style={styles.step}>
          <View style={styles.track}>
            <View style={[styles.dot, step.date && styles.completedDot]} />
            {index < steps.length - 1 && <View style={styles.connector} />}
          </View>
          <View style={styles.details}>
            <Text variant="small">{step.label}</Text>
            {step.date && (
              <Text variant="caption" style={styles.date}>
                {new Date(step.date).toLocaleString()}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 14, minHeight: 55 },
  track: { alignItems: 'center', width: 18 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: theme.colors.line },
  completedDot: { backgroundColor: theme.colors.green[500] },
  connector: { width: 2, flex: 1, backgroundColor: theme.colors.line },
  details: { paddingBottom: 16 },
  date: { color: theme.colors.muted },
});
