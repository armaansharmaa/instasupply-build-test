import type { ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from './theme';
export function Screen({
  children,
  dark = false,
  contentStyle,
}: {
  children: ReactNode;
  dark?: boolean;
  contentStyle?: ViewStyle;
}) {
  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: dark ? theme.colors.ink : theme.colors.surface }]}
    >
      <StatusBar style={dark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.safe}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, contentStyle]}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 20 },
});
