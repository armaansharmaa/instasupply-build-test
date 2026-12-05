import { Stack } from 'expo-router';
import { useAuth } from '../../src/features/auth/AuthContext';
import { useChallenge } from '../../src/features/auth/challengeStore';
export default function AuthLayout() {
  const { session, status } = useAuth();
  const challenge = useChallenge((state) => state.challenge);
  const verify = !!session && (!!status?.phone_confirmed || !!challenge);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !verify}>
        <Stack.Screen name="phone" />
      </Stack.Protected>
      <Stack.Protected guard={verify}>
        <Stack.Screen name="verify" />
      </Stack.Protected>
    </Stack>
  );
}
