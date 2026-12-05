import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { MessageCircle } from 'lucide-react-native';
import { OtpError, requestChallenge, verifyChallenge } from '../../src/features/auth/api';
import { useAuth } from '../../src/features/auth/AuthContext';
import { useChallenge } from '../../src/features/auth/challengeStore';
import { signOut } from '../../src/features/auth/signOut';
import { Button } from '../../src/ui/Button';
import { OtpInput } from '../../src/ui/OtpInput';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { theme } from '../../src/ui/theme';
export default function Verify() {
  const { refresh } = useAuth();
  const { challenge, purpose, phone, setChallenge } = useChallenge();
  const [verified, setVerified] = useState(false); const [code, setCode] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false); const [remaining, setRemaining] = useState(challenge ? 30 : 0); const started = useRef(false); const busy = useRef(false);
  async function send() { if (busy.current) return; busy.current = true; setLoading(true); setError(''); try { const next = await requestChallenge(purpose ?? 'login', phone); setChallenge(next, purpose ?? 'login', phone); setRemaining(30); setCode(''); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to send a code.'); } finally { busy.current = false; setLoading(false); } }
  useEffect(() => { if (!challenge && !started.current) { started.current = true; void send(); } });
  useEffect(() => { if (!remaining) return; const timer = setTimeout(() => setRemaining(n => Math.max(0, n - 1)), 1000); return () => clearTimeout(timer); }, [remaining]);
  async function submit(value: string) {
    if ((!challenge && !verified) || busy.current) return;
    busy.current = true; setLoading(true); setError('');
    let accepted = verified;
    try {
      if (!accepted && challenge) { await verifyChallenge(challenge.challenge_id, value); accepted = true; setVerified(true); }
      const result = await refresh();
      if (result.error || !result.data?.verified) throw new Error('Verification succeeded, but your account could not be refreshed. Please try again.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unable to verify your code.';
      setError(e instanceof OtpError && e.attemptsLeft !== undefined ? `${message} ${e.attemptsLeft} attempt${e.attemptsLeft === 1 ? "" : "s"} left.` : message);
      if (!accepted) setCode('');
    } finally { busy.current = false; setLoading(false); }
  }
  return <Screen><View style={{ marginTop: 42, gap: 20 }}><View style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: theme.colors.green[50], alignItems: 'center', justifyContent: 'center' }}><MessageCircle color={theme.colors.green[700]} size={28} /></View><View style={{ gap: 10 }}><Text variant="title">Check your phone.</Text><Text style={{ color: theme.colors.muted }}>{challenge ? `Code sent to ${challenge.phone_masked}` : 'We’ll send a verification code to your phone.'}</Text></View></View><View style={{ gap: 24, marginTop: 36 }}><OtpInput value={code} onChange={setCode} onComplete={value => void submit(value)} error={error} disabled={loading || !challenge || verified} /><Button title={verified ? "Retry account refresh" : "Verify code"} loading={loading} disabled={!verified && (code.length !== 6 || !challenge)} onPress={() => void submit(code)} /><Button title={remaining ? `Resend code in ${remaining}s` : 'Resend code'} variant="secondary" disabled={remaining > 0 || loading || verified} onPress={() => void send()} /></View><View style={{ flex: 1, justifyContent: 'flex-end', paddingTop: 32 }}><Button title="Sign out" variant="secondary" onPress={() => void signOut()} /></View></Screen>;
}
