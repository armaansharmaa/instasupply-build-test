import { StyleSheet, View } from 'react-native';
import { theme } from './theme';

export function Skeleton() {
  return (
    <View accessibilityLabel="Loading" style={styles.grid}>
      {[0, 1, 2, 3].map((index) => (
        <View key={index} style={styles.tile} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: '48%', height: 190, borderRadius: 22, backgroundColor: theme.colors.line },
});
