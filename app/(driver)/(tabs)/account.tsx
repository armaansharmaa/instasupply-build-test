import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAuth } from '../../../src/features/auth/AuthContext';
import { signOut } from '../../../src/features/auth/signOut';
import { SignOutSheet } from '../../../src/features/auth/SignOutSheet';
import { useDriverDeliveries } from '../../../src/features/driver/useDriverDeliveries';
import { useDriverState } from '../../../src/features/driver/useDriverState';
import {
  Banner,
  Button,
  Card,
  OfflineBanner,
  Screen,
  StatusPill,
  Text,
  theme,
} from '../../../src/ui';

export default function DriverAccountScreen() {
  const { session } = useAuth();
  const state = useDriverState(session?.user.id);
  const deliveries = useDriverDeliveries(session?.user.id, false);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);
  const completed = deliveries.data?.filter(
    (item) =>
      item.status === 'delivered' &&
      item.delivered_at &&
      new Date(item.delivered_at).toDateString() === new Date().toDateString(),
  ).length;
  const logout = async () => {
    setLoading(true);
    try {
      await signOut();
    } catch {
      setConfirming(false);
      setError(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <Screen contentStyle={styles.content}>
      <OfflineBanner />
      <Text variant="title">Account</Text>
      <View style={styles.badges}>
        <StatusPill status="Driver" />
        <StatusPill status="Test mode" />
      </View>
      <Text style={styles.muted}>{session?.user.email}</Text>
      <Card>
        <Text variant="lead">Driver details</Text>
        <Text>Vehicle: {state.data?.vehicle_label ?? 'Not set'}</Text>
        <Text>
          Status: {state.data ? (state.data.is_online ? 'Online' : 'Offline') : 'Unavailable'}
        </Text>
        <Text>Completed today: {completed ?? '—'}</Text>
      </Card>
      {error && <Banner message="Could not sign out. Please try again." />}
      <Button
        title="Sign out"
        variant="secondary"
        loading={loading}
        onPress={() => setConfirming(true)}
      />
      <SignOutSheet
        driver
        open={confirming}
        loading={loading}
        onClose={() => setConfirming(false)}
        onConfirm={() => void logout()}
      />
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { gap: 20, paddingTop: 40 },
  muted: { color: theme.colors.muted },
  badges: { flexDirection: 'row', gap: 8 },
});
