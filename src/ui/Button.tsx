import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from './Text';
import { theme } from './theme';

type Props = {
  title: string;
  amount?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'destructive';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
};
export function Button({
  title,
  amount,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
}: Props) {
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const backgroundColor =
    variant === 'primary'
      ? theme.colors.ink
      : variant === 'destructive'
        ? theme.colors.red
        : theme.colors.chip;
  const color = variant === 'secondary' ? theme.colors.ink : theme.colors.white;
  return (
    <Animated.View style={[animatedStyle, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={amount ? `${title} ${amount}` : title}
        accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
        disabled={disabled || loading}
        onPressIn={() => {
          if (!reduced) scale.set(withTiming(0.97, { duration: theme.motion.press }));
        }}
        onPressOut={() => {
          scale.set(withTiming(1, { duration: theme.motion.press }));
        }}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPress();
        }}
        style={[styles.button, { backgroundColor, opacity: disabled ? 0.5 : 1 }]}
      >
        {loading ? (
          <ActivityIndicator color={color} />
        ) : (
          <Text variant="lead" style={{ color, fontSize: 15 }}>
            {title}
            {amount && (
              <Text variant="mono" style={{ color }}>
                {' '}
                {amount}
              </Text>
            )}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
});
