import type { Category } from '../extract/schema.ts';
import type { ListingRecord, Seller } from './store.ts';

// ONDC-style catalog entry (shape of an on_search catalog, retail v1.2 field names).
// It is not a signed ONDC network payload: there is no BPP context or registry subscription, the
// category_id is our own category, and food would also need FSSAI and packaged-commodity fields.

const DOMAIN: Record<Category, string> = {
  saree: 'ONDC:RET12', // Fashion
  dupatta: 'ONDC:RET12',
  clothing: 'ONDC:RET12',
  bag: 'ONDC:RET12',
  jewellery: 'ONDC:RET12',
  pottery: 'ONDC:RET16', // Home & Kitchen
  home_decor: 'ONDC:RET16',
  handicraft: 'ONDC:RET16',
  toy: 'ONDC:RET16',
  food: 'ONDC:RET10', // Grocery
  other: 'ONDC:RET16',
};

const MEASURE: Record<string, [string, number]> = { g: ['gram', 1], kg: ['kilogram', 1], ml: ['millilitre', 1], litre: ['litre', 1], metre: ['metre', 1] };

const title = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function ondcCatalogItem(l: ListingRecord, seller: Seller, baseUrl: string) {
  const f = l.fields;
  const image = l.photo_path ? `${baseUrl}/api/listings/${l.id}/photo` : undefined;
  const loose = f.unit !== null && f.unit in MEASURE;
  const inStock = f.quantity !== null && f.quantity > 0;
  // ONDC counts are strings; "99" is the convention for "available" when the count isn't tracked.
  const available = loose ? (inStock ? '99' : '0') : String(Math.max(0, Math.floor(f.quantity ?? 0)));
  const price = f.price_inr !== null ? f.price_inr.toFixed(2) : null;

  const attributes = [
    ['colour', f.colour],
    ['material', f.material],
    ['size', f.size],
    ['handmade', f.handmade === null ? null : String(f.handmade)],
  ].filter(([, v]) => v) as Array<[string, string]>;

  const item = {
    id: l.id,
    time: { label: l.status === 'published' && inStock ? 'enable' : 'disable', timestamp: l.created_at },
    descriptor: {
      name: f.title_en,
      short_desc: f.title_local,
      long_desc: f.description_en,
      ...(image ? { symbol: image, images: [image] } : {}),
    },
    quantity: {
      unitized: { measure: loose ? { unit: MEASURE[f.unit!][0], value: String(f.quantity) } : { unit: 'unit', value: '1' } },
      available: { count: available },
      maximum: { count: available },
    },
    price: { currency: 'INR', value: price, maximum_value: price },
    category_id: title(f.category),
    location_id: `${seller.id}-L1`,
    fulfillment_id: '1',
    '@ondc/org/returnable': false,
    '@ondc/org/cancellable': true,
    '@ondc/org/available_on_cod': false,
    '@ondc/org/time_to_ship': 'P2D',
    '@ondc/org/seller_pickup_return': false,
    '@ondc/org/contact_details_consumer_care': `${seller.name},,${seller.phone}`,
    tags: [
      { code: 'origin', list: [{ code: 'country', value: 'IND' }] },
      ...(attributes.length ? [{ code: 'attribute', list: attributes.map(([code, value]) => ({ code, value })) }] : []),
      ...(f.features.length ? [{ code: 'features', list: f.features.map((value, i) => ({ code: `feature_${i + 1}`, value })) }] : []),
    ],
  };

  return {
    context: { domain: DOMAIN[f.category], country: 'IND', core_version: '1.2.0' },
    message: {
      catalog: {
        'bpp/descriptor': { name: 'Bolo Becho' },
        'bpp/providers': [
          {
            id: seller.id,
            descriptor: { name: seller.name, short_desc: seller.village ?? '' },
            locations: [{ id: `${seller.id}-L1`, address: { locality: seller.village ?? '', country: 'IND' } }],
            fulfillments: [{ id: '1', type: 'Delivery', contact: { phone: seller.phone } }],
            items: [item],
          },
        ],
      },
    },
    links: { page: `${baseUrl}/p/${l.id}` },
  };
}
