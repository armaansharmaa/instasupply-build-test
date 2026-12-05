import { Redirect, type Href } from 'expo-router';
import { useAuth } from '../src/features/auth/AuthContext';
import { useChallenge } from '../src/features/auth/challengeStore';
export default function Index() {
  const { session, status } = useAuth();
  const challenge = useChallenge((state) => state.challenge);
  const destination = !session
    ? '/(auth)/welcome'
    : !status?.verified
      ? status?.phone_confirmed || challenge
        ? '/(auth)/verify'
        : '/(auth)/phone'
      : status.role === 'driver'
        ? '/(driver)/(tabs)/deliveries'
        : '/(customer)/(tabs)/shop';
  return <Redirect href={destination as Href} />;
}
