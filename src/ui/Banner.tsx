import { StyleSheet, View } from 'react-native';
import { Text } from './Text';

export function Banner({ message }: { message: string }) {
  return (
    <View accessibilityRole="alert" style={styles.banner}>
      <Text variant="small">{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: '#FFF3D6', padding: 12, borderRadius: 12 },
});
