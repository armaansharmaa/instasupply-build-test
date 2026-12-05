import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { Text } from './Text';
import { theme } from './theme';

export function TextField({
  label,
  leading,
  error,
  secureTextEntry,
  ...props
}: TextInputProps & { label: string; leading?: ReactNode; error?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.group}>
      <Text variant="small" style={styles.label}>
        {label}
      </Text>
      <View style={[styles.field, error && styles.error]}>
        {leading}
        <TextInput
          accessibilityLabel={label}
          maxFontSizeMultiplier={1.3}
          placeholderTextColor="#909090"
          {...props}
          secureTextEntry={secureTextEntry && !visible}
          style={[styles.input, props.style]}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            onPress={() => setVisible(!visible)}
            style={({ pressed }) => [styles.eyeButton, pressed && styles.pressed]}
          >
            {visible ? (
              <EyeOff size={20} color={theme.colors.muted} />
            ) : (
              <Eye size={20} color={theme.colors.muted} />
            )}
          </Pressable>
        )}
      </View>
      {error && (
        <Text variant="small" accessibilityRole="alert" style={{ color: theme.colors.red }}>
          {error}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { color: theme.colors.ink },
  field: {
    minHeight: 56,
    borderRadius: theme.radius.input,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  eyeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -12,
  },
  pressed: { opacity: 0.65 },
  error: { borderColor: theme.colors.red },
  input: {
    flex: 1,
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    color: theme.colors.ink,
    paddingVertical: 15,
  },
});
