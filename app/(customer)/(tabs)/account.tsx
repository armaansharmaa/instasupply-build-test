import { StyleSheet } from 'react-native';
import { useState } from 'react';
import Constants from 'expo-constants';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../src/features/auth/AuthContext';
import { signOut } from '../../../src/features/auth/signOut';
import { supabase } from '../../../src/lib/supabase';
import { Button } from '../../../src/ui/Button';
import { Banner, Card, OfflineBanner, StatusPill } from '../../../src/ui';
import { Screen } from '../../../src/ui/Screen';
import { Text } from '../../../src/ui/Text';
import { theme } from '../../../src/ui/theme';
export default function Account() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const profile = useQuery({
    queryKey: ['profile', session?.user.id],
    enabled: !!session?.user.id,
    queryFn: async () => {
      const result = await supabase
        .from('profiles')
        .select('full_name, phone')
        .eq('id', session!.user.id)
        .single();
      if (result.error) throw result.error;
      return result.data;
    },
  });
  async function logout() {
    setLoading(true);
    setError('');
    try {
      await signOut();
    } catch {
      setError('Could not sign out. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  const phone = profile.data?.phone;
  return (
    <Screen contentStyle={styles.content}>
      <Text variant="title">Account</Text>
      <OfflineBanner />
      {error ? <Banner message={error} /> : null}
      <StatusPill status="Test mode" />
      <Card>
        {profile.isPending ? (
          <Text>Loading account…</Text>
        ) : profile.isError ? (
          <>
            <Text>Couldn’t load your profile.</Text>
            <Button title="Try again" variant="secondary" onPress={() => void profile.refetch()} />
          </>
        ) : (
          <>
            <Text variant="heading">{profile.data?.full_name || 'Customer'}</Text>
            <Text>{phone ? `•••${phone.slice(-4)}` : 'No phone number'}</Text>
          </>
        )}
        <Text>{session?.user.email}</Text>
      </Card>
      <Button
        title="Sign out"
        variant="secondary"
        loading={loading}
        onPress={() => void logout()}
      />
      <Text variant="small" style={{ color: theme.colors.muted }}>
        Version {Constants.expoConfig?.version ?? '1.0.0'}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20, paddingTop: 40 },
});
