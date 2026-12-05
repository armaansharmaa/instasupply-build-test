import { Tabs } from 'expo-router';
import { Truck, UserRound } from 'lucide-react-native';
import { theme } from '../../../src/ui/theme';
export default function DriverTabs() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.green[700],
        tabBarLabelStyle: { fontFamily: theme.fonts.semi },
      }}
    >
      <Tabs.Screen
        name="deliveries"
        options={{
          title: 'Deliveries',
          tabBarIcon: ({ color, size }) => <Truck color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, size }) => <UserRound color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
