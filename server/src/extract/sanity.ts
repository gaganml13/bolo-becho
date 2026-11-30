import type { NumberMention } from './normalise.ts';
import type { Category, ExtractWarning, Listing } from './schema.ts';

/** Plausible selling-price range (₹) for one item/pack, per category. Outside it is flagged, not rejected. */
export const PRICE_RANGES: Record<Category, [number, number]> = {
  saree: [300, 300_000],
  dupatta: [150, 100_000],
  clothing: [100, 100_000],
  bag: [80, 50_000],
  jewellery: [20, 1_000_000],
  pottery: [20, 50_000],
  home_decor: [30, 200_000],
  handicraft: [30, 500_000],
  toy: [20, 20_000],
  food: [10, 10_000],
  other: [5, 1_000_000],
};

const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/**
 * Flags listings that need the seller's attention:
 * - missing required fields (name, price, quantity) → severity "error" (block publishing)
 * - price implausible for the category (e.g. a saree at ₹12) → "warning"
 * - price that disagrees with an explicitly spoken amount → "warning"
 */
export function sanityCheck(listing: Listing, mentions: NumberMention[] = []): ExtractWarning[] {
  const warnings: ExtractWarning[] = [];

  if (!listing.product_name?.trim()) {
    warnings.push({ code: 'missing_required', field: 'product_name', severity: 'error', message: 'Product name was not mentioned' });
  }
  if (listing.price_inr === null) {
    warnings.push({ code: 'missing_required', field: 'price_inr', severity: 'error', message: 'Price was not mentioned' });
  }
  if (listing.quantity === null) {
    warnings.push({ code: 'missing_required', field: 'quantity', severity: 'error', message: 'Quantity / stock was not mentioned' });
  }

  if (listing.price_inr !== null) {
    const [min, max] = PRICE_RANGES[listing.category];
    if (listing.price_inr < min) {
      warnings.push({
        code: 'price_too_low',
        field: 'price_inr',
        severity: 'warning',
        message: `${fmt(listing.price_inr)} looks too low for ${listing.category.replace('_', ' ')} (usually at least ${fmt(min)}). Did you mean ${fmt(listing.price_inr * 100)}?`,
      });
    } else if (listing.price_inr > max) {
      warnings.push({
        code: 'price_too_high',
        field: 'price_inr',
        severity: 'warning',
        message: `${fmt(listing.price_inr)} looks too high for ${listing.category.replace('_', ' ')} (usually at most ${fmt(max)})`,
      });
    }

    const spoken = mentions.filter((m) => m.kind === 'money').map((m) => m.value);
    if (spoken.length && !spoken.includes(listing.price_inr)) {
      warnings.push({
        code: 'price_conflict',
        field: 'price_inr',
        severity: 'warning',
        message: `Price ${fmt(listing.price_inr)} differs from the amount spoken (${spoken.map(fmt).join(' / ')})`,
      });
    }
  }

  if (listing.quantity !== null && (listing.unit === 'piece' || listing.unit === 'set' || listing.unit === 'pair' || listing.unit === 'box')) {
    if (listing.quantity > 10_000 || !Number.isInteger(listing.quantity)) {
      warnings.push({
        code: 'quantity_implausible',
        field: 'quantity',
        severity: 'warning',
        message: `${listing.quantity} ${listing.unit} looks unusual for a single listing`,
      });
    }
  }
  return warnings;
}
