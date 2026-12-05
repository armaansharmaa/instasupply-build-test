import { StyleSheet } from 'react-native';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { Text } from '../../ui/Text';
import { theme } from '../../ui/theme';
import { useAuth } from './AuthContext';
import { signOut } from './signOut';
export function AccountScreen() {
  const { session } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function logout() {
    setLoading(true);
    try {
      await signOut();
    } catch {
      setError('Could not sign out. Please try again.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <Screen contentStyle={styles.content}>
      <Text variant="title">Account</Text>
      <Text style={{ color: theme.colors.muted }}>{session?.user.email}</Text>
      {error ? <Text style={{ color: theme.colors.red }}>{error}</Text> : null}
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
});
