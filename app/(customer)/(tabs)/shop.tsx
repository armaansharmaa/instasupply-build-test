import { Screen } from '../../../src/ui/Screen';
import { Text } from '../../../src/ui/Text';
import { theme } from '../../../src/ui/theme';
export default function Shop() { return <Screen contentStyle={{ gap: 12, paddingTop: 40 }}><Text variant="title">Shop</Text><Text style={{ color: theme.colors.muted }}>Your jobsite essentials are coming soon.</Text></Screen>; }
