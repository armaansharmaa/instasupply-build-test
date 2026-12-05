import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { theme } from './theme';

export function EmptyState({ title, message }: { title: string; message?: string }) {
  return (
    <View style={styles.container}>
      <Text variant="lead" style={styles.title}>
        {title}
      </Text>
      {message && <Text style={styles.message}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: 36, alignItems: 'center', gap: 8 },
  title: { textAlign: 'center' },
  message: { color: theme.colors.muted, textAlign: 'center' },
});
