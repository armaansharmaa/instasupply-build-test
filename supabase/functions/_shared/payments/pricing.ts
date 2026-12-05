export const DELIVERY_FEE_CENTS = 999;
export const TAX_RATE_BP = 1300;
export const MAX_TOTAL_CENTS = 1_000_000;
export const MIN_TOTAL_CENTS = 50;
export const MAX_LINES = 20;
export const MAX_QTY = 99;

export type PricingErrorCode =
  | 'empty_cart'
  | 'too_many_lines'
  | 'duplicate_product'
  | 'invalid_quantity'
  | 'unknown_product'
  | 'inactive_product'
  | 'total_too_high'
  | 'total_too_low';

export class PricingError extends Error {
  constructor(public readonly code: PricingErrorCode, message: string = code) {
    super(message);
    this.name = 'PricingError';
  }
}

export type CartLine = { productId: string; quantity: number };
export type CatalogProduct = { priceCents: number; isActive: boolean; name: string };

export function computeTax(taxableCents: number): number {
  if (!Number.isSafeInteger(taxableCents) || taxableCents < 0) {
    throw new RangeError('Taxable cents must be a non-negative safe integer');
  }
  // Split before multiplying so the calculation remains exact even near MAX_SAFE_INTEGER.
  const wholeHundreds = Math.floor(taxableCents / 100);
  const remainder = taxableCents % 100;
  return wholeHundreds * 13 + Math.floor((remainder * 13 + 50) / 100);
}

export function priceCart(lines: CartLine[], catalog: Map<string, CatalogProduct>) {
  if (lines.length === 0) throw new PricingError('empty_cart');
  if (lines.length > MAX_LINES) throw new PricingError('too_many_lines');

  const seen = new Set<string>();
  let subtotalCents = 0;
  const items = lines.map(({ productId, quantity }) => {
    if (seen.has(productId)) throw new PricingError('duplicate_product');
    seen.add(productId);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
      throw new PricingError('invalid_quantity');
    }
    const product = catalog.get(productId);
    if (!product) throw new PricingError('unknown_product');
    if (!product.isActive) throw new PricingError('inactive_product');
    const unitPriceCents = product.priceCents;
    if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents <= 0) {
      throw new PricingError(
        unitPriceCents <= 0 ? 'total_too_low' : 'total_too_high',
        'Catalog price must be a positive safe integer',
      );
    }
    if (unitPriceCents > Math.floor(Number.MAX_SAFE_INTEGER / quantity)) {
      throw new PricingError('total_too_high');
    }
    const lineTotalCents = unitPriceCents * quantity;
    if (lineTotalCents > MAX_TOTAL_CENTS - subtotalCents) {
      throw new PricingError('total_too_high');
    }
    subtotalCents += lineTotalCents;
    return { productId, name: product.name, unitPriceCents, quantity, lineTotalCents };
  });

  const taxableCents = subtotalCents + DELIVERY_FEE_CENTS;
  const taxCents = computeTax(taxableCents);
  const totalCents = taxableCents + taxCents;
  if (!Number.isSafeInteger(totalCents) || totalCents > MAX_TOTAL_CENTS) {
    throw new PricingError('total_too_high');
  }
  if (totalCents < MIN_TOTAL_CENTS) throw new PricingError('total_too_low');
  return { items, subtotalCents, deliveryFeeCents: DELIVERY_FEE_CENTS, taxCents, totalCents };
}
