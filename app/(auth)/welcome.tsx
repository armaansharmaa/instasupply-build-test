import { router, type Href } from 'expo-router';
import { ArrowUpRight, Truck } from 'lucide-react-native';
import { View, StyleSheet } from 'react-native';
import { Button } from '../../src/ui/Button';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { theme } from '../../src/ui/theme';
export default function Welcome() {
  return (
    <Screen dark contentStyle={styles.screenContent}>
      <View style={styles.brandHeader}>
        <Text variant="lead" style={styles.brandName}>
          instasupply<Text style={{ color: theme.colors.green[300] }}>.</Text>
        </Text>
        <ArrowUpRight color={theme.colors.green[300]} size={23} />
      </View>
      <View style={styles.heroSection}>
        <View style={styles.iconContainer}>
          <Truck color={theme.colors.green[300]} size={38} strokeWidth={1.5} />
        </View>
        <View style={{ gap: 18 }}>
          <Text variant="caption" style={styles.eyebrow}>
            THE JOBSITE, DELIVERED
          </Text>
          <Text variant="hero" style={styles.headline}>
            Building supplies to your jobsite, tracked live.
          </Text>
          <Text style={styles.description}>
            Less time running around. More time getting the job done.
          </Text>
        </View>
      </View>
      <View style={{ gap: 12 }}>
        <Button
          title="Create account"
          variant="secondary"
          onPress={() => router.push('/(auth)/sign-up' as Href)}
        />
        <Button
          title="Sign in"
          onPress={() => router.push('/(auth)/sign-in' as Href)}
          style={styles.signInButton}
        />
        <Text variant="small" style={styles.footerText}>
          Built for the way you work.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: { justifyContent: 'space-between', paddingVertical: 36 },
  brandHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandName: { color: 'white', letterSpacing: -0.5 },
  heroSection: { gap: 28, paddingVertical: 60 },
  iconContainer: {
    width: 76,
    height: 76,
    borderRadius: 26,
    backgroundColor: '#18281E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: theme.colors.green[300], letterSpacing: 2 },
  headline: { color: 'white', letterSpacing: 0 },
  description: { color: '#B3B7B3', maxWidth: 310 },
  signInButton: { borderWidth: 1, borderColor: '#474747', borderRadius: 999 },
  footerText: { color: '#888', textAlign: 'center', marginTop: 12 },
});
