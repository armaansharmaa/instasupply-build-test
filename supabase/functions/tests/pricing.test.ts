import { assertEquals, assertThrows } from '@std/assert';
import {
  computeTax,
  priceCart,
  PricingError,
  type PricingErrorCode,
} from '../_shared/payments/pricing.ts';

const catalog = new Map([
  ['a', { name: 'Board', priceCents: 1_000, isActive: true }],
  ['b', { name: 'Screws', priceCents: 250, isActive: true }],
  ['inactive', { name: 'Old', priceCents: 100, isActive: false }],
]);

function assertPricingError(code: PricingErrorCode, fn: () => unknown) {
  const error = assertThrows(fn, PricingError);
  assertEquals(error.code, code);
}

Deno.test('prices snapshots using integer CAD cents and applies delivery and HST', () => {
  assertEquals(
    priceCart([{ productId: 'a', quantity: 2 }, { productId: 'b', quantity: 3 }], catalog),
    {
      items: [
        { productId: 'a', name: 'Board', unitPriceCents: 1000, quantity: 2, lineTotalCents: 2000 },
        { productId: 'b', name: 'Screws', unitPriceCents: 250, quantity: 3, lineTotalCents: 750 },
      ],
      subtotalCents: 2750,
      deliveryFeeCents: 999,
      taxCents: 487,
      totalCents: 4236,
    },
  );
});

Deno.test('rounds HST half up at fractions and exact half cents', () => {
  for (
    const [taxable, expected] of [[0, 0], [1, 0], [3, 0], [4, 1], [50, 7], [150, 20], [999, 130]]
  ) {
    assertEquals(computeTax(taxable), expected, `taxable ${taxable}`);
  }
});

Deno.test('computes large safe-integer tax exactly and rejects non-integer input', () => {
  for (const taxable of [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 92, 1_000_000]) {
    const expected = Number((BigInt(taxable) * 13n + 50n) / 100n);
    assertEquals(computeTax(taxable), expected);
  }
  for (const taxable of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assertThrows(() => computeTax(taxable), RangeError);
  }
});

Deno.test('rejects empty carts and carts over 20 lines', () => {
  assertPricingError('empty_cart', () => priceCart([], catalog));
  assertPricingError(
    'too_many_lines',
    () =>
      priceCart(
        Array.from({ length: 21 }, (_, i) => ({ productId: `${i}`, quantity: 1 })),
        catalog,
      ),
  );
});

Deno.test('accepts 20 distinct lines and maximum quantity', () => {
  const products = new Map(Array.from({ length: 20 }, (_, i) => [
    `${i}`,
    { name: `${i}`, priceCents: 1, isActive: true },
  ]));
  const result = priceCart(
    Array.from({ length: 20 }, (_, i) => ({
      productId: `${i}`,
      quantity: 99,
    })),
    products,
  );
  assertEquals(result.subtotalCents, 1980);
  assertEquals(result.items.length, 20);
});

Deno.test('rejects duplicates, unknown and inactive products', () => {
  assertPricingError(
    'duplicate_product',
    () => priceCart([{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 2 }], catalog),
  );
  assertPricingError(
    'unknown_product',
    () => priceCart([{ productId: 'missing', quantity: 1 }], catalog),
  );
  assertPricingError(
    'inactive_product',
    () => priceCart([{ productId: 'inactive', quantity: 1 }], catalog),
  );
});

Deno.test('rejects invalid quantities', () => {
  for (const quantity of [0, -1, 100, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assertPricingError(
      'invalid_quantity',
      () => priceCart([{ productId: 'a', quantity }], catalog),
    );
  }
});

Deno.test('accepts the total cap and rejects amounts exceeding it after tax', () => {
  const product = { name: 'Cap', priceCents: 883_957, isActive: true };
  const products = new Map([['cap', product]]);
  assertEquals(priceCart([{ productId: 'cap', quantity: 1 }], products).totalCents, 1_000_000);
  product.priceCents++;
  assertPricingError(
    'total_too_high',
    () => priceCart([{ productId: 'cap', quantity: 1 }], products),
  );
});

Deno.test('rejects unsafe, fractional and non-positive catalog prices', () => {
  for (const priceCents of [0, -1]) {
    assertPricingError(
      'total_too_low',
      () =>
        priceCart(
          [{ productId: 'x', quantity: 1 }],
          new Map([['x', { name: 'X', priceCents, isActive: true }]]),
        ),
    );
  }
  for (const priceCents of [0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assertPricingError(
      'total_too_high',
      () =>
        priceCart(
          [{ productId: 'x', quantity: 1 }],
          new Map([['x', { name: 'X', priceCents, isActive: true }]]),
        ),
    );
  }
  assertPricingError(
    'total_too_high',
    () =>
      priceCart(
        [{ productId: 'x', quantity: 99 }],
        new Map([['x', { name: 'X', priceCents: Number.MAX_SAFE_INTEGER, isActive: true }]]),
      ),
  );
});

Deno.test('rejects an oversized subtotal accumulated across individually valid lines', () => {
  const products = new Map([
    ['a', { name: 'A', priceCents: 600_000, isActive: true }],
    ['b', { name: 'B', priceCents: 600_000, isActive: true }],
  ]);
  assertPricingError(
    'total_too_high',
    () => priceCart([{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }], products),
  );
});
