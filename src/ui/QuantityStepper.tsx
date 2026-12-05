import { Pressable, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { Text } from './Text';

export function QuantityStepper({
  quantity,
  onChange,
  name,
}: {
  quantity: number;
  onChange: (quantity: number) => void;
  name: string;
}) {
  const reduced = useReducedMotion();
  function change(nextQuantity: number) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onChange(nextQuantity);
  }
  return (
    <Animated.View
      layout={reduced ? undefined : LinearTransition.duration(250)}
      style={styles.stepper}
    >
      {quantity === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add ${name}`}
          onPress={() => change(1)}
          style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
        >
          <Text variant="small">Add +</Text>
        </Pressable>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove one ${name}`}
            onPress={() => change(quantity - 1)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
          >
            <Text variant="lead">−</Text>
          </Pressable>
          <Text variant="small" accessibilityLabel={`${quantity} ${name}`}>
            {quantity}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add one ${name}`}
            disabled={quantity >= 99}
            onPress={() => change(quantity + 1)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
          >
            <Text variant="lead">+</Text>
          </Pressable>
        </>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stepper: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: 'white',
    overflow: 'hidden',
  },
  pressed: { opacity: 0.55 },
  stepButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
});
