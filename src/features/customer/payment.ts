import 'react-native-get-random-values';
import { PaymentSheet } from '@stripe/stripe-react-native';
import { Platform } from 'react-native';
import { theme } from '../../ui/theme';
export function newIdempotencyKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function paymentSheetParams(secret: string): PaymentSheet.SetupParams {
  return {
    paymentIntentClientSecret: secret,
    merchantDisplayName: 'InstaSupply',
    link: { display: PaymentSheet.LinkDisplay.NEVER },
    returnURL: 'instasupply://stripe-redirect',
    appearance: {
      colors: { primary: theme.colors.ink },
      shapes: { borderRadius: 16 },
      ...(Platform.OS === 'ios' ? { font: { family: theme.fonts.regular } } : {}),
    },
  };
}
