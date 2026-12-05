export const theme = {
  colors: { ink: '#0A0A0A', white: '#FFFFFF', green: { 500: '#1E9E5A', 700: '#17693A', 300: '#43C07D', 50: '#E7F5EC' }, amber: '#E7A81B', red: '#D92D20', surface: '#F7F7F5', chip: '#F4F4F2', line: '#E8E8E8', muted: '#6A6A6A', tiles: ['#FBEEC6', '#F9E1EE', '#F0E3D0', '#ECE8F5', '#DCEAFE', '#D8EEF5'] },
  radius: { card: 22, input: 16, pill: 999 }, spacing: [0, 4, 8, 12, 16, 20, 24, 32],
  motion: { press: 150, enter: 250, spring: { damping: 18, stiffness: 180 } },
  fonts: { regular: 'PlusJakartaSans_400Regular', medium: 'PlusJakartaSans_500Medium', semi: 'PlusJakartaSans_600SemiBold', bold: 'PlusJakartaSans_700Bold', extra: 'PlusJakartaSans_800ExtraBold', mono: 'SpaceMono_400Regular' },
} as const;
