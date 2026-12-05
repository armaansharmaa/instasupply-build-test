import { Button, Sheet, Text } from '../../ui';

export function SignOutSheet({
  open,
  loading,
  onClose,
  onConfirm,
  driver = false,
}: {
  open: boolean;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
  driver?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      <Text variant="heading">Sign out?</Text>
      <Text>
        {driver
          ? 'Signing out stops location tracking. You can sign back in at any time.'
          : 'You can sign back in at any time to see your orders.'}
      </Text>
      <Button title="Sign out" variant="destructive" loading={loading} onPress={onConfirm} />
      <Button title="Stay signed in" variant="secondary" disabled={loading} onPress={onClose} />
    </Sheet>
  );
}
