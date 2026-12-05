import { Text as NativeText, type TextProps } from 'react-native';
import { theme } from './theme';

type Variant = 'hero' | 'title' | 'heading' | 'lead' | 'body' | 'small' | 'caption' | 'mono';
const variants: Record<Variant, { fontSize: number; lineHeight: number; fontFamily: string }> = {
  hero: { fontSize: 34, lineHeight: 42, fontFamily: theme.fonts.extra },
  title: { fontSize: 28, lineHeight: 36, fontFamily: theme.fonts.bold },
  heading: { fontSize: 22, lineHeight: 30, fontFamily: theme.fonts.bold },
  lead: { fontSize: 17, lineHeight: 25, fontFamily: theme.fonts.semi },
  body: { fontSize: 15, lineHeight: 23, fontFamily: theme.fonts.regular },
  small: { fontSize: 13, lineHeight: 20, fontFamily: theme.fonts.medium },
  caption: { fontSize: 11, lineHeight: 16, fontFamily: theme.fonts.bold },
  mono: { fontSize: 15, lineHeight: 23, fontFamily: theme.fonts.mono },
};
export function Text({ variant = 'body', style, ...props }: TextProps & { variant?: Variant }) {
  return (
    <NativeText
      maxFontSizeMultiplier={1.3}
      {...props}
      style={[{ color: theme.colors.ink }, variants[variant], style]}
    />
  );
}
