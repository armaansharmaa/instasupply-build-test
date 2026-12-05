import { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { MessageCircle } from 'lucide-react-native';
import { OtpError, requestChallenge, verifyChallenge } from '../../src/features/auth/api';
import { useAuth } from '../../src/features/auth/AuthContext';
import { useChallenge } from '../../src/features/auth/challengeStore';
import { signOut } from '../../src/features/auth/signOut';
import { SignOutSheet } from '../../src/features/auth/SignOutSheet';
import { Button } from '../../src/ui/Button';
import { OtpInput } from '../../src/ui/OtpInput';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { theme } from '../../src/ui/theme';
export default function Verify() {
  const { refresh } = useAuth();
  const { challenge, purpose, phone, setChallenge } = useChallenge();
  const [verified, setVerified] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [remaining, setRemaining] = useState(challenge ? 30 : 0);
  const started = useRef(false);
  const busy = useRef(false);
  async function send() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const next = await requestChallenge(purpose ?? 'login', phone);
      setChallenge(next, purpose ?? 'login', phone);
      setRemaining(30);
      setCode('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send a code.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  useEffect(() => {
    if (!challenge && !started.current) {
      started.current = true;
      void send();
    }
  });
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  async function submit(value: string) {
    if ((!challenge && !verified) || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    let accepted = verified;
    try {
      if (!accepted && challenge) {
        await verifyChallenge(challenge.challenge_id, value);
        accepted = true;
        setVerified(true);
      }
      const result = await refresh();
      if (result.error || !result.data?.verified)
        throw new Error(
          'Verification succeeded, but your account could not be refreshed. Please try again.',
        );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to verify your code.';
      setError(
        error instanceof OtpError && error.attemptsLeft !== undefined
          ? `${message} ${error.attemptsLeft} attempt${error.attemptsLeft === 1 ? '' : 's'} left.`
          : message,
      );
      if (!accepted) setCode('');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.iconContainer}>
          <MessageCircle color={theme.colors.green[700]} size={28} />
        </View>
        <View style={{ gap: 8 }}>
          <Text variant="title">Check your phone.</Text>
          <Text style={{ color: theme.colors.muted }}>
            {challenge
              ? `Code sent to ${challenge.phone_masked}`
              : 'We’ll send a verification code to your phone.'}
          </Text>
        </View>
      </View>
      <View style={styles.form}>
        <OtpInput
          value={code}
          onChange={setCode}
          onComplete={(value) => void submit(value)}
          error={error}
          disabled={loading || !challenge || verified}
        />
        <Button
          title={verified ? 'Retry account refresh' : 'Verify code'}
          loading={loading}
          disabled={!verified && (code.length !== 6 || !challenge)}
          onPress={() => void submit(code)}
        />
        <Button
          title={remaining ? `Resend code in ${remaining}s` : 'Resend code'}
          variant="secondary"
          disabled={remaining > 0 || loading || verified}
          onPress={() => void send()}
        />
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
  header: { marginTop: 40, gap: 20 },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: theme.colors.green[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: { gap: 24, marginTop: 36 },
  footer: { flex: 1, justifyContent: 'flex-end', paddingTop: 32 },
});
