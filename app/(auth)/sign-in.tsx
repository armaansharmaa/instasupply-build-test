import { useState } from 'react';
import { router, type Href } from 'expo-router';
import { Pressable, View, StyleSheet } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { supabase } from '../../src/lib/supabase';
import { Button } from '../../src/ui/Button';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { TextField } from '../../src/ui/TextField';
import { theme } from '../../src/ui/theme';
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function submit() {
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) setError('Unable to sign in. Check your email and password.');
    } catch {
      setError('Unable to connect. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <Screen>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
      >
        <ArrowLeft color={theme.colors.ink} />
      </Pressable>
      <View style={styles.header}>
        <Text variant="title">Welcome back.</Text>
        <Text style={{ color: theme.colors.muted }}>Sign in to pick up where you left off.</Text>
      </View>
      <View style={styles.form}>
        <TextField
          label="Email"
          placeholder="you@example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
        />
        <TextField
          label="Password"
          placeholder="Your password"
          secureTextEntry
          autoComplete="current-password"
          value={password}
          onChangeText={setPassword}
        />
        {error ? (
          <Text variant="small" accessibilityRole="alert" style={{ color: theme.colors.red }}>
            {error}
          </Text>
        ) : null}
        <Button title="Sign in" loading={loading} onPress={() => void submit()} />
      </View>
      <View style={styles.footer}>
        <View style={styles.footerRow}>
          <Text style={styles.footerText}>New to InstaSupply?</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(auth)/sign-up' as Href)}
            style={({ pressed }) => [styles.footerButton, pressed && styles.pressed]}
          >
            <Text style={styles.footerLink}>Create account</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.65 },
  backButton: {
    alignSelf: 'flex-start',
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    padding: 8,
    marginLeft: -8,
  },
  header: { marginTop: 40, gap: 8 },
  form: { gap: 20, marginTop: 36 },
  footer: { flex: 1, justifyContent: 'flex-end', paddingTop: 32 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  footerButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  footerText: { textAlign: 'center', color: theme.colors.muted },
  footerLink: { color: theme.colors.green[700], fontFamily: theme.fonts.bold },
});
