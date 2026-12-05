import { ActivityIndicator, StyleSheet } from 'react-native';
import { theme } from './theme';

export function Loading() {
  return <ActivityIndicator color={theme.colors.ink} style={styles.indicator} />;
}

const styles = StyleSheet.create({ indicator: { padding: 30 } });
