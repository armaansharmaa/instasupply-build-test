import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Text } from './Text';
import { theme } from './theme';

export function OtpInput({
  value,
  onChange,
  onComplete,
  error,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  const ref = useRef<React.ElementRef<typeof TextInput>>(null);
  const x = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (error && !reduced)
      x.value = withSequence(
        withTiming(-8, { duration: 50 }),
        withTiming(8, { duration: 100 }),
        withTiming(0, { duration: 50 }),
      );
  }, [error, reduced, x]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Six digit verification code"
        style={({ pressed }) => pressed && styles.pressed}
        onPress={() => ref.current?.focus()}
      >
        <Animated.View style={[styles.row, animated]}>
          {Array.from({ length: 6 }, (_, index) => (
            <View key={index} style={[styles.cell, error && { borderColor: theme.colors.red }]}>
              <Text variant="heading">{value[index] ?? ''}</Text>
            </View>
          ))}
        </Animated.View>
      </Pressable>
      <TextInput
        ref={ref}
        value={value}
        editable={!disabled}
        onChangeText={(input) => {
          const digits = input.replace(/\D/g, '').slice(0, 6);
          onChange(digits);
          if (digits.length === 6 && digits !== value) onComplete(digits);
        }}
        style={styles.hidden}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
        accessibilityLabel="Verification code"
      />
      {error && (
        <Text variant="small" accessibilityRole="alert" style={styles.smallText}>
          {error}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  pressed: { opacity: 0.65 },
  row: { flexDirection: 'row', gap: 8 },
  cell: {
    flex: 1,
    height: 62,
    borderRadius: 16,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1 },

  smallText: { color: theme.colors.red, marginTop: 12 },
});
