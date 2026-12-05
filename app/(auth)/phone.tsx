import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Smartphone } from 'lucide-react-native';
import { requestChallenge } from '../../src/features/auth/api';
import { useChallenge } from '../../src/features/auth/challengeStore';
import { signOut } from '../../src/features/auth/signOut';
import { SignOutSheet } from '../../src/features/auth/SignOutSheet';
import { Button } from '../../src/ui/Button';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { TextField } from '../../src/ui/TextField';
import { theme } from '../../src/ui/theme';
function format(digits: string) {
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
export default function Phone() {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const setChallenge = useChallenge((state) => state.setChallenge);
  async function submit() {
    setError('');
    if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) {
      setError('Enter a valid 10-digit phone number.');
      return;
    }
    setLoading(true);
    try {
      const phone = `+1${digits}`;
      const challenge = await requestChallenge('enroll', phone);
      setChallenge(challenge, 'enroll', phone);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send a code. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.iconContainer}>
          <Smartphone color={theme.colors.green[700]} size={28} />
        </View>
        <View style={{ gap: 8 }}>
          <Text variant="title">Secure your account.</Text>
          <Text style={{ color: theme.colors.muted }}>
            We’ll text you a one-time code to verify your phone number.
          </Text>
        </View>
      </View>
      <View style={styles.form}>
        <TextField
          label="Phone number"
          placeholder="(555) 555-0101"
          keyboardType="phone-pad"
          autoComplete="tel-national"
          value={format(digits)}
          onChangeText={(value) => setDigits(value.replace(/\D/g, '').slice(0, 10))}
          leading={
            <View style={styles.prefix}>
              <Text variant="lead">+1</Text>
            </View>
          }
        />
        {error ? (
          <Text variant="small" accessibilityRole="alert" style={{ color: theme.colors.red }}>
            {error}
          </Text>
        ) : null}
        <Button title="Send verification code" loading={loading} onPress={() => void submit()} />
        <Text variant="small" style={{ color: theme.colors.muted }}>
          Message and data rates may apply.
        </Text>
      </View>
      <View style={styles.footer}>
        <Button title="Sign out" variant="secondary" onPress={() => setConfirmingSignOut(true)} />
        <SignOutSheet
          open={confirmingSignOut}
          loading={signingOut}
          onClose={() => setConfirmingSignOut(false)}
          onConfirm={() => {
            setSigningOut(true);
            void signOut()
              .catch(() => {
                setConfirmingSignOut(false);
                setError('Could not sign out. Please try again.');
              })
              .finally(() => setSigningOut(false));
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  prefix: {
    backgroundColor: theme.colors.chip,
    borderRadius: theme.radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },

  header: { marginTop: 40, gap: 20 },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: theme.colors.green[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: { marginTop: 36, gap: 20 },
  footer: { flex: 1, justifyContent: 'flex-end', paddingTop: 32 },
});
