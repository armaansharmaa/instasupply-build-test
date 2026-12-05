import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Bolt,
  Box,
  BrickWall,
  Construction,
  Droplet,
  Glasses,
  Hammer,
  Layers,
  Package,
  PaintBucket,
  PanelsTopLeft,
  Ruler,
  Shield,
  Trash2,
  Wrench,
  ChevronRight,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchProducts, type Product } from '../../../src/features/customer/api';
import { useCart } from '../../../src/features/cart/store';
import {
  CartBar,
  Chip,
  EmptyState,
  OfflineBanner,
  QuantityStepper,
  Skeleton,
} from '../../../src/ui';
import { Button } from '../../../src/ui/Button';
import { Text } from '../../../src/ui/Text';
import { theme } from '../../../src/ui/theme';
import { money } from '../../../src/lib/money';

const icons: Record<string, typeof Box> = {
  box: Box,
  bolt: Bolt,
  droplet: Droplet,
  'panels-top-left': PanelsTopLeft,
  'trash-2': Trash2,
  hammer: Hammer,
  layers: Layers,
  'brick-wall': BrickWall,
  construction: Construction,
  glasses: Glasses,
  'paint-bucket': PaintBucket,
  ruler: Ruler,
  shield: Shield,
  wrench: Wrench,
  package: Package,
};
const categories = ['All', 'Lumber', 'Sheet goods', 'Fasteners', 'Concrete', 'Safety'];
export default function Shop() {
  const router = useRouter();
  const [category, setCategory] = useState('All');
  const query = useQuery({ queryKey: ['products'], queryFn: fetchProducts });
  const quantities = useCart((state) => state.quantities);
  const setQuantity = useCart((state) => state.setQuantity);
  const products = query.data ?? [];
  const visible = products.filter(
    (product) =>
      category === 'All' ||
      product.category.toLowerCase() === category.toLowerCase() ||
      (category === 'Sheet goods' && product.category.toLowerCase() === 'drywall'),
  );
  const count = products.reduce((sum, product) => sum + (quantities[product.id] ?? 0), 0);
  const total = products.reduce(
    (sum, product) => sum + product.price_cents * (quantities[product.id] ?? 0),
    0,
  );
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
        contentContainerStyle={{ padding: 20, paddingBottom: count ? 100 : 24, gap: 20 }}
      >
        <OfflineBanner />
        <View>
          <Text variant="small" style={styles.mutedText}>
            Deliver to
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Set delivery address at checkout"
            onPress={() => router.push('/(customer)/checkout')}
            style={({ pressed }) => [styles.addressChip, pressed && styles.pressed]}
          >
            <Text variant="lead">Your jobsite </Text>
            <ChevronRight size={18} />
          </Pressable>
        </View>
        <Text variant="title">Shop supplies</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {categories.map((name) => (
            <Chip
              key={name}
              title={name}
              selected={category === name}
              onPress={() => setCategory(name)}
            />
          ))}
        </ScrollView>
        {query.isPending ? (
          <Skeleton />
        ) : query.isError ? (
          <>
            <EmptyState
              title="Couldn’t load products"
              message="Check your connection and try again."
            />
            <Button title="Try again" variant="secondary" onPress={() => void query.refetch()} />
          </>
        ) : visible.length === 0 ? (
          <EmptyState title="No products found" message="Try another category or refresh." />
        ) : (
          <View style={styles.productGrid}>
            {visible.map((product) => (
              <ProductTile
                key={product.id}
                product={product}
                quantity={quantities[product.id] ?? 0}
                onChange={(quantity) => setQuantity(product.id, quantity)}
              />
            ))}
          </View>
        )}
      </ScrollView>
      <CartBar count={count} total={total} onPress={() => router.push('/(customer)/checkout')} />
    </SafeAreaView>
  );
}

function ProductTile({
  product,
  quantity,
  onChange,
}: {
  product: Product;
  quantity: number;
  onChange: (quantity: number) => void;
}) {
  const Icon = icons[product.icon.toLowerCase()] ?? Box;
  const backgroundColor = /^#[0-9a-f]{6}$/i.test(product.tile_color)
    ? product.tile_color
    : theme.colors.tiles[0];
  return (
    <View style={[styles.productTile, { backgroundColor }]}>
      <Icon size={28} color={theme.colors.ink} />
      <Text variant="lead" style={styles.productName}>
        {product.name}
      </Text>
      <Text variant="small" style={styles.mutedText}>
        {product.unit_label === 'each' ? 'each' : `per ${product.unit_label}`}
      </Text>
      <Text variant="mono">{money(product.price_cents)}</Text>
      <QuantityStepper name={product.name} quantity={quantity} onChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.65 },
  addressChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.line,
  },

  container: { flex: 1, backgroundColor: theme.colors.surface },
  productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  productTile: {
    width: '48%',
    flexGrow: 1,
    maxWidth: '49%',
    minHeight: 205,
    borderRadius: theme.radius.card,
    padding: 16,
    justifyContent: 'space-between',
    gap: 8,
  },
  mutedText: { color: theme.colors.muted },
  productName: { fontSize: 15, lineHeight: 21 },
});
