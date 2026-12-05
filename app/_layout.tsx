import '../src/features/tracking/locationTask';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { SpaceMono_400Regular } from '@expo-google-fonts/space-mono';
import { QueryClientProvider } from '@tanstack/react-query';
import { StripeProvider, handleURLCallback } from '@stripe/stripe-react-native';
import { Linking, Platform, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { env } from '../src/lib/env';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setupNotificationHandler } from '../src/features/notifications/register';
import { usePushRegistration } from '../src/features/notifications/usePushRegistration';
import { useSession } from '../src/features/auth/useSession';
import { useSessionStatus } from '../src/features/auth/useSessionStatus';
import { AuthContext } from '../src/features/auth/AuthContext';
import { signOut } from '../src/features/auth/signOut';
import { useTrackingCleanup } from '../src/features/tracking/useTrackingCleanup';
import { queryClient } from '../src/lib/queryClient';
import { Screen } from '../src/ui/Screen';
import { Text } from '../src/ui/Text';
import { Button } from '../src/ui/Button';

void SplashScreen.preventAutoHideAsync();
setupNotificationHandler();
function Gate() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    SpaceMono_400Regular,
  });
  const { session, loading } = useSession();
  const statusQuery = useSessionStatus(session);
  useTrackingCleanup(session?.user.id, !loading && (!session || statusQuery.isSuccess));
  const waiting = (!fontsLoaded && !fontError) || loading || (!!session && statusQuery.isPending);
  const status = statusQuery.data ?? null;
  const pushPrimer = usePushRegistration(
    session && status?.verified && status.role === 'driver' ? session.user.id : undefined,
  );
  useEffect(() => {
    if (!waiting) void SplashScreen.hideAsync();
  }, [waiting]);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const handle = (url: string | null | undefined) => {
      if (url?.startsWith('instasupply://stripe-redirect'))
        void handleURLCallback(url).catch(() => {});
    };
    void Linking.getInitialURL()
      .then(handle)
      .catch(() => {});
    const subscription = Linking.addEventListener('url', (event) => handle(event.url));
    return () => subscription.remove();
  }, []);
  if (waiting) return null;
  if (session && (statusQuery.isError || !status))
    return (
      <Screen contentStyle={styles.content}>
        <Text variant="title">We couldn’t load your account.</Text>
        <Text>Check your connection and try again.</Text>
        <Button title="Try again" onPress={() => void statusQuery.refetch()} />
        <Button variant="secondary" title="Sign out" onPress={() => void signOut()} />
      </Screen>
    );
  const verified = !!session && !!status?.verified;
  return (
    <AuthContext.Provider value={{ session, status, refresh: statusQuery.refetch }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!verified}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={verified && status?.role === 'customer'}>
          <Stack.Screen name="(customer)" />
        </Stack.Protected>
        <Stack.Protected guard={verified && status?.role === 'driver'}>
          <Stack.Screen name="(driver)" />
        </Stack.Protected>
      </Stack>
      {pushPrimer}
    </AuthContext.Provider>
  );
}
export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StripeProvider
            publishableKey={env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY}
            urlScheme="instasupply"
          >
            <StatusBar style="dark" />
            <Gate />
          </StripeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  content: { justifyContent: 'center', gap: 16 },
});
