import { useRef, useState } from 'react';
import { Platform, Pressable, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useStripe } from '@stripe/stripe-react-native';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react-native';
import { useCart } from '../../src/features/cart/store';
import {
  createOrder,
  fetchProducts,
  OrderError,
  saveOrderAttempt,
  type OrderInput,
  type Product,
} from '../../src/features/customer/api';
import { useDeliveryAddress } from '../../src/features/customer/useDeliveryAddress';
import { newIdempotencyKey, paymentSheetParams } from '../../src/features/customer/payment';
import { money } from '../../src/lib/money';
import { Button } from '../../src/ui/Button';
import { Banner, Card, EmptyState, OfflineBanner, QuantityStepper } from '../../src/ui';
import { Screen } from '../../src/ui/Screen';
import { Text } from '../../src/ui/Text';
import { TextField } from '../../src/ui/TextField';
import { theme } from '../../src/ui/theme';

export default function Checkout() {
  const router = useRouter();
  const stripe = useStripe();
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: fetchProducts });
  const quantities = useCart((state) => state.quantities);
  const setQuantity = useCart((state) => state.setQuantity);
  const clear = useCart((state) => state.clear);
  const key = useRef(newIdempotencyKey());
  const attempt = useRef<OrderInput | null>(null);
  const busy = useRef(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverAmount, setServerAmount] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const deliveryAddress = useDeliveryAddress(locked, setError);
  const { address, coordinates, validatingAddress } = deliveryAddress;
  const products = productsQuery.data ?? [];
  const selected = products.filter((product) => quantities[product.id]);
  const subtotal = selected.reduce(
    (sum, product) => sum + product.price_cents * quantities[product.id],
    0,
  );
  const fee = 999;
  const tax = Math.floor(((subtotal + fee) * 13 + 50) / 100);
  const total = subtotal + fee + tax;
  async function pay() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      let input = attempt.current;
      if (!input) {
        if (address.trim().length < 5 || address.trim().length > 200)
          throw new Error('Enter a delivery address between 5 and 200 characters.');
        if (!selected.length) throw new Error('Add items before checking out.');
        if (Object.keys(quantities).length !== selected.length)
          throw new Error('Some cart items are unavailable. Refresh the shop before checking out.');
        if (!coordinates) throw new Error('Please validate your delivery address before paying.');
        input = {
          items: selected.map((product) => ({
            product_id: product.id,
            quantity: quantities[product.id],
          })),
          dropoff: { address: address.trim(), lat: coordinates.lat, lng: coordinates.lng },
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        };
        attempt.current = input;
        setLocked(true);
      }
      const order = await createOrder(key.current, input);
      setServerAmount(order.amount);
      await saveOrderAttempt(order.order_id, key.current, input);
      const initialized = await stripe.initPaymentSheet({
        ...paymentSheetParams(order.client_secret),
        primaryButtonLabel: `Pay ${money(order.amount)}`,
      });
      if (initialized.error) {
        router.replace({
          pathname: '/(customer)/order/[id]',
          params: { id: order.order_id, paymentError: '1' },
        });
        return;
      }
      const result = await stripe.presentPaymentSheet();
      if (!result.error) {
        clear();
        router.replace({
          pathname: '/(customer)/order/[id]',
          params: { id: order.order_id, confirming: '1' },
        });
      } else
        router.replace({
          pathname: '/(customer)/order/[id]',
          params: {
            id: order.order_id,
            ...(result.error.code === 'Canceled' ? {} : { paymentError: '1' }),
          },
        });
    } catch (error) {
      if (
        error instanceof OrderError &&
        [
          'invalid_body',
          'forbidden',
          'not_found',
          'order_not_payable',
          'empty_cart',
          'unknown_product',
          'inactive_product',
          'invalid_quantity',
          'duplicate_product',
          'too_many_lines',
          'total_too_high',
          'total_too_low',
          'too_many_pending',
        ].includes(error.code)
      ) {
        key.current = newIdempotencyKey();
        attempt.current = null;
        setLocked(false);
        setServerAmount(null);
      }
      setError(
        error instanceof Error ? error.message : 'Could not start payment. Please try again.',
      );
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  return (
    <Screen contentStyle={{ gap: 20 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
      >
        <ArrowLeft color={theme.colors.ink} />
      </Pressable>
      <Text variant="title">Checkout</Text>
      <OfflineBanner />
      {error ? <Banner message={error} /> : null}
      {locked && (
        <Banner message="Retrying the same order safely. Your order details are locked until payment starts." />
      )}
      <DeliveryAddressCard deliveryAddress={deliveryAddress} locked={locked} loading={loading} />
      <CartItemsCard
        query={productsQuery}
        products={selected}
        quantities={quantities}
        locked={locked}
        onQuantityChange={setQuantity}
      />
      <Card>
        <TextField
          label="Delivery notes (optional)"
          multiline
          maxLength={280}
          value={notes}
          editable={!locked}
          onChangeText={setNotes}
          placeholder="Gate code, drop-off instructions…"
        />
        <Text variant="small" style={styles.mutedText}>
          {notes.length}/280
        </Text>
      </Card>
      <OrderSummaryCard subtotal={subtotal} fee={fee} tax={tax} total={total} />
      <Button
        title="Pay"
        amount={money(serverAmount ?? total)}
        loading={loading}
        disabled={
          !selected.length || productsQuery.isPending || productsQuery.isError || validatingAddress
        }
        onPress={() => void pay()}
      />
    </Screen>
  );
}

function DeliveryAddressCard({
  deliveryAddress,
  locked,
  loading,
}: {
  deliveryAddress: ReturnType<typeof useDeliveryAddress>;
  locked: boolean;
  loading: boolean;
}) {
  const {
    address,
    resolvedAddress,
    validatingAddress,
    updateAddress,
    validateAddress,
    getCurrentLocation,
  } = deliveryAddress;
  return (
    <Card>
      <Text variant="lead">Delivery address</Text>
      <TextField
        label="Address"
        placeholder="Street address, Toronto, ON"
        value={address}
        maxLength={200}
        editable={!locked}
        onChangeText={updateAddress}
        onBlur={() => void validateAddress()}
        onSubmitEditing={() => void validateAddress()}
        returnKeyType="done"
      />
      {Platform.OS === 'android' && (
        <Text variant="small" style={styles.mutedText}>
          Android needs location permission to validate a typed address.
        </Text>
      )}
      {validatingAddress ? (
        <Text variant="small">Validating address…</Text>
      ) : resolvedAddress ? (
        <Text variant="small">Resolved: {resolvedAddress}</Text>
      ) : null}
      <Button
        title="Use my location"
        variant="secondary"
        disabled={locked || loading || validatingAddress}
        onPress={() => void getCurrentLocation()}
      />
      <Text variant="small" style={styles.mutedText}>
        Include your city and postal code. Serving the Toronto area.
      </Text>
    </Card>
  );
}

function CartItemsCard({
  query,
  products,
  quantities,
  locked,
  onQuantityChange,
}: {
  query: UseQueryResult<Product[], Error>;
  products: Product[];
  quantities: Record<string, number>;
  locked: boolean;
  onQuantityChange: (id: string, quantity: number) => void;
}) {
  let content;
  if (query.isPending) {
    content = <Text>Loading items…</Text>;
  } else if (query.isError) {
    content = (
      <>
        <Text>Couldn’t load your cart.</Text>
        <Button title="Try again" variant="secondary" onPress={() => void query.refetch()} />
      </>
    );
  } else if (!products.length) {
    content = <EmptyState title="Your cart is empty" message="Add supplies from the shop." />;
  } else {
    content = products.map((product) => (
      <View key={product.id} style={styles.cartItem}>
        <Text variant="small">{product.name}</Text>
        <View style={styles.itemRow}>
          <Text variant="mono">{money(product.price_cents * quantities[product.id])}</Text>
          {!locked && (
            <QuantityStepper
              name={product.name}
              quantity={quantities[product.id]}
              onChange={(quantity) => onQuantityChange(product.id, quantity)}
            />
          )}
        </View>
      </View>
    ));
  }
  return (
    <Card>
      <Text variant="lead">Your items</Text>
      {content}
    </Card>
  );
}

function OrderSummaryCard({
  subtotal,
  fee,
  tax,
  total,
}: {
  subtotal: number;
  fee: number;
  tax: number;
  total: number;
}) {
  const lines = [
    ['Subtotal', subtotal],
    ['Delivery', fee],
    ['HST (13%)', tax],
    ['Total', total],
  ] as const;
  return (
    <Card>
      <Text variant="lead">Order summary</Text>
      {lines.map(([label, amount]) => (
        <View key={label} style={styles.summaryRow}>
          <Text>{label}</Text>
          <Text variant="mono">{money(amount)}</Text>
        </View>
      ))}
      <Text variant="small" style={styles.mutedText}>
        Estimate. The final amount is set by the server.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.65 },
  backButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', minWidth: 44 },
  cartItem: {
    gap: 8,
    borderBottomWidth: 1,
    borderColor: theme.colors.line,
    paddingBottom: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mutedText: { color: theme.colors.muted },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});
