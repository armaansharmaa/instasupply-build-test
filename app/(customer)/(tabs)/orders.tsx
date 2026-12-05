import { Screen } from '../../../src/ui/Screen';
import { Text } from '../../../src/ui/Text';
import { theme } from '../../../src/ui/theme';
export default function Orders() { return <Screen contentStyle={{ gap: 12, paddingTop: 40 }}><Text variant="title">Orders</Text><Text style={{ color: theme.colors.muted }}>Your orders will appear here.</Text></Screen>; }
