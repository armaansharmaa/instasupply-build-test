import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useAuth } from '../../../src/features/auth/AuthContext';
import { signOut } from '../../../src/features/auth/signOut';
import { useDriverDeliveries } from '../../../src/features/driver/useDriverDeliveries';
import { useDriverState } from '../../../src/features/driver/useDriverState';
import { Banner, Button, Card, OfflineBanner, Screen, Text, theme } from '../../../src/ui';

export default function DriverAccountScreen() {
  const { session } = useAuth();
  const state = useDriverState(session?.user.id);
  const deliveries = useDriverDeliveries(session?.user.id, false);
  const [loading, setLoading] = useState(false);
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
      setError(true);
    } finally {
      setLoading(false);
    }
  };
  return (
    <Screen contentStyle={styles.content}>
      <OfflineBanner />
      <Text variant="title">Account</Text>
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
        onPress={() => void logout()}
      />
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { gap: 20, paddingTop: 40 },
  muted: { color: theme.colors.muted },
});
