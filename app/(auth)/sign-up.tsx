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
export default function SignUp() {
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
        <Text variant="title">Let’s get to work.</Text>
        <Text style={{ color: theme.colors.muted }}>
          Create your customer account in a few steps.
        </Text>
      </View>
      <SignUpForm />
      <View style={styles.footer}>
        <Text variant="small" style={styles.driverHint}>
          Drivers are onboarded by InstaSupply.
        </Text>
        <View style={styles.footerRow}>
          <Text style={styles.footerText}>Already have an account?</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(auth)/sign-in' as Href)}
            style={({ pressed }) => [styles.footerButton, pressed && styles.pressed]}
          >
            <Text style={styles.footerLink}>Sign in</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

function SignUpForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function submit() {
    setError('');
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || password.length < 8) {
      setError('Enter your name, a valid email and a password of at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });
      if (authError) setError(authError.message);
      else if (!data.session) setError('Check your email to confirm your account, then sign in.');
    } catch {
      setError('Unable to connect. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <View style={styles.form}>
      <TextField
        label="Full name"
        placeholder="Your name"
        autoComplete="name"
        value={name}
        onChangeText={setName}
      />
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
        placeholder="Create a password"
        secureTextEntry
        autoComplete="new-password"
        value={password}
        onChangeText={setPassword}
      />
      <Text variant="small" style={styles.passwordHint}>
        {password.length >= 8
          ? 'Looks good — use a unique password.'
          : 'At least 8 characters. Make it unique.'}
      </Text>
      {error ? (
        <Text variant="small" accessibilityRole="alert" style={{ color: theme.colors.red }}>
          {error}
        </Text>
      ) : null}
      <Button title="Create account" loading={loading} onPress={() => void submit()} />
    </View>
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
  header: { marginTop: 32, gap: 8 },
  form: { gap: 20, marginTop: 32 },
  passwordHint: { color: theme.colors.muted, marginTop: -8 },
  footer: { flex: 1, justifyContent: 'flex-end', paddingTop: 32, gap: 12 },
  driverHint: { textAlign: 'center', color: theme.colors.muted },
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
