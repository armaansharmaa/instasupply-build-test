import { Pressable, StyleSheet } from 'react-native';
import Animated, { FadeInUp, FadeOutDown, useReducedMotion } from 'react-native-reanimated';
import { Text } from './Text';
import { theme } from './theme';
import { money } from '../lib/money';

export function CartBar({
  count,
  total,
  onPress,
}: {
  count: number;
  total: number;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  if (!count) return null;
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInUp.springify().damping(18).stiffness(180)}
      exiting={reduced ? undefined : FadeOutDown}
      style={styles.cartWrap}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View cart, ${count} items, ${money(total)}`}
        onPress={onPress}
        style={({ pressed }) => [styles.cart, pressed && styles.pressed]}
      >
        <Text variant="lead" style={styles.summary}>
          {count} {count === 1 ? 'item' : 'items'} ·{' '}
          <Text variant="mono" style={styles.amount}>
            {money(total)}
          </Text>
        </Text>
        <Text variant="small" style={styles.action}>
          View cart →
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  summary: { color: 'white', flex: 1, fontSize: 14 },
  amount: { color: 'white', fontSize: 14 },
  action: { color: 'white' },
  cartWrap: { position: 'absolute', bottom: 12, left: 20, right: 20 },
  cart: {
    backgroundColor: theme.colors.ink,
    borderRadius: 999,
    minHeight: 60,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
