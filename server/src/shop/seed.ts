import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Listing } from '../extract/schema.ts';
import type { ListingRecord, Seller, Store } from './store.ts';

// Six sample listings from three demo sellers, so a fresh install never shows an empty app.
// Demo sellers have no phone number: ordering on WhatsApp is switched off for demo listings.
// Photos (seed/*.jpg) are generated illustrations, not product photos.

interface SeedListing {
  photo: string;
  transcript: string;
  fields: Listing;
}

const conf = (c: Partial<Listing['field_confidence']>): Listing['field_confidence'] => ({
  product_name: 0.95, category: 0.95, material: 0, colour: 0, size: 0, price_inr: 0.95, quantity: 0.9, unit: 0.9, handmade: 0, ...c,
});

const SELLERS: Array<{ seller: Omit<Seller, 'id'>; listings: SeedListing[] }> = [
  {
    seller: { name: 'ಲಕ್ಷ್ಮಮ್ಮ (Lakshmamma)', phone: '', language: 'kn-IN', village: 'Channapatna, Ramanagara', is_demo: true },
    listings: [
      {
        photo: 'channapatna-toy-set.jpg',
        transcript: 'ಇದು ಚನ್ನಪಟ್ಟಣ ಮರದ ಆಟಿಕೆ ಸೆಟ್, ಕೈಯಿಂದ ಮಾಡಿದ್ದು, ನೈಸರ್ಗಿಕ ಬಣ್ಣ, ಬೆಲೆ ಆರುನೂರ ಐವತ್ತು ರೂಪಾಯಿ, ಎಂಟು ಸೆಟ್ ಇವೆ',
        fields: {
          product_name: 'ಚನ್ನಪಟ್ಟಣ ಮರದ ಆಟಿಕೆ ಸೆಟ್',
          category: 'toy',
          material: 'wood',
          colour: 'multicolour',
          size: null,
          price_inr: 650,
          quantity: 8,
          unit: 'set',
          features: ['natural colours', 'lacquer finish'],
          handmade: true,
          title_en: 'Channapatna Wooden Toy Set',
          title_local: 'ಚನ್ನಪಟ್ಟಣ ಮರದ ಆಟಿಕೆ ಸೆಟ್',
          description_en: 'Handmade Channapatna wooden toys finished in natural lacquer colours. A set of 3 toys: stacking rings, a doll and a ball.',
          description_local: 'ನೈಸರ್ಗಿಕ ಬಣ್ಣದ ಕೈಯಿಂದ ಮಾಡಿದ ಚನ್ನಪಟ್ಟಣ ಮರದ ಆಟಿಕೆಗಳು. ಒಂದು ಸೆಟ್‌ನಲ್ಲಿ 3 ಆಟಿಕೆಗಳು: ಉಂಗುರ ಸ್ತಂಭ, ಗೊಂಬೆ ಮತ್ತು ಚೆಂಡು.',
          field_confidence: conf({ material: 0.9, colour: 0.6, handmade: 0.9 }),
        },
      },
      {
        photo: 'channapatna-spinning-tops.jpg',
        transcript: 'ಚನ್ನಪಟ್ಟಣ ಬುಗುರಿ, ಮರದ್ದು, ಒಂದಕ್ಕೆ ನೂರ ಇಪ್ಪತ್ತು ರೂಪಾಯಿ, ಇಪ್ಪತ್ತೈದು ಇವೆ',
        fields: {
          product_name: 'ಚನ್ನಪಟ್ಟಣ ಬುಗುರಿ',
          category: 'toy',
          material: 'wood',
          colour: 'multicolour',
          size: null,
          price_inr: 120,
          quantity: 25,
          unit: 'piece',
          features: ['lacquer finish'],
          handmade: true,
          title_en: 'Channapatna Wooden Spinning Top',
          title_local: 'ಚನ್ನಪಟ್ಟಣ ಮರದ ಬುಗುರಿ',
          description_en: 'Hand-turned wooden spinning top from Channapatna with lacquer colours.',
          description_local: 'ಚನ್ನಪಟ್ಟಣದ ಕೈಯಿಂದ ತಿರುಗಿಸಿ ಮಾಡಿದ ಬಣ್ಣದ ಮರದ ಬುಗುರಿ.',
          field_confidence: conf({ material: 0.9, colour: 0.6, handmade: 0.8 }),
        },
      },
    ],
  },
  {
    seller: { name: 'ಶಾಂತಮ್ಮ (Shantamma)', phone: '', language: 'kn-IN', village: 'Ilkal, Bagalkot', is_demo: true },
    listings: [
      {
        photo: 'ilkal-silk-cotton-saree.jpg',
        transcript: 'ಇಳಕಲ್ ಸೀರೆ, ಹಸಿರು ಬಣ್ಣ, ಕೆಂಪು ತೋಪು ತೆನೆ ಅಂಚು, ರೇಷ್ಮೆ ಹತ್ತಿ, ಕೈಮಗ್ಗ, ಬೆಲೆ ಎರಡು ಸಾವಿರದ ನಾನೂರು, ನಾಲ್ಕು ಇವೆ',
        fields: {
          product_name: 'ಇಳಕಲ್ ಸೀರೆ',
          category: 'saree',
          material: 'silk-cotton',
          colour: 'green, red',
          size: null,
          price_inr: 2400,
          quantity: 4,
          unit: 'piece',
          features: ['handwoven', 'tope teni border'],
          handmade: true,
          title_en: 'Green Ilkal Silk-Cotton Saree with Red Border',
          title_local: 'ಕೆಂಪು ಅಂಚಿನ ಹಸಿರು ಇಳಕಲ್ ಸೀರೆ',
          description_en: 'Handloom Ilkal saree in silk-cotton, green body with the traditional red tope teni border.',
          description_local: 'ಕೈಮಗ್ಗದ ರೇಷ್ಮೆ-ಹತ್ತಿ ಇಳಕಲ್ ಸೀರೆ, ಹಸಿರು ಮೈ ಮತ್ತು ಸಾಂಪ್ರದಾಯಿಕ ಕೆಂಪು ತೋಪು ತೆನೆ ಅಂಚು.',
          field_confidence: conf({ material: 0.9, colour: 0.95, handmade: 0.95 }),
        },
      },
      {
        photo: 'ilkal-cotton-saree.jpg',
        transcript: 'ನೀಲಿ ಇಳಕಲ್ ಹತ್ತಿ ಸೀರೆ, ಕೆಂಪು ಅಂಚು, ಸಾವಿರದ ಮುನ್ನೂರ ಐವತ್ತು ರೂಪಾಯಿ, ಆರು ಇವೆ',
        fields: {
          product_name: 'ನೀಲಿ ಇಳಕಲ್ ಹತ್ತಿ ಸೀರೆ',
          category: 'saree',
          material: 'cotton',
          colour: 'blue, red',
          size: null,
          price_inr: 1350,
          quantity: 6,
          unit: 'piece',
          features: ['handwoven'],
          handmade: true,
          title_en: 'Blue Ilkal Cotton Saree',
          title_local: 'ನೀಲಿ ಇಳಕಲ್ ಹತ್ತಿ ಸೀರೆ',
          description_en: 'Everyday Ilkal cotton saree, blue with a red border, woven on a handloom.',
          description_local: 'ಕೆಂಪು ಅಂಚಿನ ನೀಲಿ ಇಳಕಲ್ ಹತ್ತಿ ಸೀರೆ, ಕೈಮಗ್ಗದಲ್ಲಿ ನೇಯ್ದದ್ದು.',
          field_confidence: conf({ material: 0.95, colour: 0.95, handmade: 0.8 }),
        },
      },
    ],
  },
  {
    seller: { name: 'कमला देवी (Kamla Devi)', phone: '', language: 'hi-IN', village: 'Bikaner, Rajasthan', is_demo: true },
    listings: [
      {
        photo: 'mango-pickle.jpg',
        transcript: 'घर का बना आम का अचार, सरसों के तेल में, आधा किलो का जार एक सौ अस्सी रुपये',
        fields: {
          product_name: 'आम का अचार',
          category: 'food',
          material: null,
          colour: null,
          size: null,
          price_inr: 180,
          quantity: 500,
          unit: 'g',
          features: ['made in mustard oil'],
          handmade: true,
          title_en: 'Homemade Mango Pickle (500 g)',
          title_local: 'घर का बना आम का अचार (500 ग्राम)',
          description_en: 'Raw mango pickle made at home in mustard oil. 500 g jar.',
          description_local: 'सरसों के तेल में घर पर बना कच्चे आम का अचार। 500 ग्राम का जार।',
          field_confidence: conf({ handmade: 0.9 }),
        },
      },
      {
        photo: 'bikaneri-papad.jpg',
        transcript: 'बीकानेरी मूंग पापड़, हाथ से बेले हुए, ढाई सौ ग्राम का पैक नब्बे रुपये',
        fields: {
          product_name: 'बीकानेरी मूंग पापड़',
          category: 'food',
          material: null,
          colour: null,
          size: null,
          price_inr: 90,
          quantity: 250,
          unit: 'g',
          features: ['hand-rolled'],
          handmade: true,
          title_en: 'Bikaneri Moong Dal Papad (250 g)',
          title_local: 'बीकानेरी मूंग पापड़ (250 ग्राम)',
          description_en: 'Hand-rolled moong dal papad from Bikaner with black pepper and cumin. 250 g pack.',
          description_local: 'काली मिर्च और जीरे वाले, हाथ से बेले बीकानेरी मूंग दाल पापड़। 250 ग्राम का पैक।',
          field_confidence: conf({ handmade: 0.9 }),
        },
      },
    ],
  },
];

export const DEMO_LISTING_COUNT = SELLERS.reduce((n, s) => n + s.listings.length, 0);
export const demoSeedData = () => SELLERS;

/** Adds the demo sellers and their published listings once (no-op if they already exist). */
export function seedDemo(store: Store, seedDir: string): { created: number } {
  if (store.demoSellers().length) return { created: 0 };
  let created = 0;
  store.db.exec('BEGIN');
  try {
    for (const { seller, listings } of SELLERS) {
      const { seller: s } = store.createSeller(seller);
      for (const l of listings) {
        const rec = store.createListing(s.id, { fields: l.fields, transcript: l.transcript, confidence: null, is_demo: true });
        store.savePhoto(rec.id, readFileSync(join(seedDir, l.photo)), 'jpg');
        store.updateListing(rec.id, { status: 'published' });
        created++;
      }
    }
    store.db.exec('COMMIT');
  } catch (err) {
    store.db.exec('ROLLBACK');
    throw err;
  }
  return { created };
}

/** All published demo listings with their (demo) sellers, newest seller first. */
export function demoListings(store: Store): Array<[ListingRecord, Seller]> {
  return store.demoSellers().flatMap((s) => store.listingsForSeller(s.id).filter((l) => l.status === 'published').map((l) => [l, s] as [ListingRecord, Seller]));
}

/** Copies the demo listings into a seller's own shop (marked demo), so voice commands have something to act on. */
export function copyDemoInto(store: Store, sellerId: string): ListingRecord[] {
  const out: ListingRecord[] = [];
  for (const [l] of demoListings(store)) {
    const copy = store.createListing(sellerId, { fields: l.fields, transcript: l.transcript, confidence: null, is_demo: true });
    if (l.photo_path) store.copyPhoto(l.photo_path, copy.id);
    out.push(store.updateListing(copy.id, { status: 'published' }));
  }
  return out;
}
