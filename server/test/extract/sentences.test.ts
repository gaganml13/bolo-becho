import { describe, expect, it } from 'vitest';
import { extractListing } from '../../src/extract/index.ts';
import type { Listing, WarningCode } from '../../src/extract/schema.ts';

// Real seller-style sentences: Hindi (Devanagari + romanised), Kannada (script + romanised),
// Bhojpuri, English and code-mixed Hinglish/Kanglish. Run through the rule-based path
// (no LLM key), which is what the app uses offline or without ANTHROPIC_API_KEY.

interface Case {
  say: string;
  language: string;
  expect: Partial<Listing>;
  features?: string[];
  warnings?: WarningCode[];
}

const cases: Case[] = [
  {
    say: 'Yeh laal banarasi silk dupatta hai, asli zari ka kaam, keemat barah sau rupaye, teen piece hain',
    language: 'hi-IN',
    expect: { product_name: 'laal banarasi silk dupatta', category: 'dupatta', material: 'silk', colour: 'red', price_inr: 1200, quantity: 3, unit: 'piece', title_en: 'Red Banarasi Silk Dupatta' },
    features: ['zari work', 'pure'],
    warnings: [],
  },
  {
    say: 'यह लाल बनारसी सिल्क दुपट्टा है, असली ज़री का काम है, और इसकी कीमत बारह सौ रुपये है।',
    language: 'hi-IN',
    expect: { product_name: 'लाल बनारसी सिल्क दुपट्टा', category: 'dupatta', material: 'silk', colour: 'red', price_inr: 1200, quantity: null },
    features: ['zari work'],
    warnings: ['missing_required'],
  },
  {
    say: 'ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಕೈಯಿಂದ ನೇಯ್ದದ್ದು, ಇದರ ಬೆಲೆ ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ.',
    language: 'kn-IN',
    expect: { product_name: 'ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ', category: 'saree', material: 'silk', colour: 'red', price_inr: 1500, handmade: true },
    features: ['handwoven'],
    warnings: ['missing_required'],
  },
  {
    say: 'Mitti ke diye, ek set mein barah diye, dhai sau rupaye ka set, paanch set available',
    language: 'hi-IN',
    expect: { product_name: 'Mitti ke diye', category: 'pottery', material: 'terracotta', price_inr: 250, quantity: 5, unit: 'set' },
    warnings: [],
  },
  {
    say: 'Desi ghee ke besan laddoo, paav kilo ka dibba dedh sau rupaye',
    language: 'hi-IN',
    expect: { product_name: 'besan laddoo', category: 'food', price_inr: 150, quantity: 250, unit: 'g' },
    features: ['made with desi ghee'],
    warnings: [],
  },
  {
    say: 'Mirror work wala cotton jhola bag, price 850, 5 piece stock mein hai',
    language: 'hi-IN',
    expect: { product_name: 'Mirror work wala cotton jhola bag', category: 'bag', material: 'cotton', price_inr: 850, quantity: 5, unit: 'piece' },
    features: ['mirror work'],
    warnings: [],
  },
  {
    say: 'ಕೈಯಿಂದ ಮಾಡಿದ ಹಿತ್ತಾಳೆ ದೀಪ, ಬೆಲೆ ಎರಡು ಸಾವಿರ, ಮೂರು ಇವೆ',
    language: 'kn-IN',
    expect: { product_name: 'ಹಿತ್ತಾಳೆ ದೀಪ', category: 'home_decor', material: 'brass', price_inr: 2000, quantity: 3, unit: 'piece', handmade: true },
    warnings: [],
  },
  {
    say: 'Ondu saavira rupayi, hasiru cotton saree, eradu ide',
    language: 'kn-IN',
    expect: { product_name: 'hasiru cotton saree', category: 'saree', material: 'cotton', colour: 'green', price_inr: 1000, quantity: 2 },
    warnings: [],
  },
  {
    say: 'Sawa sau rupaye mein ek darjan chudiyan, kaanch ki, laal aur hare rang mein',
    language: 'hi-IN',
    expect: { category: 'jewellery', material: 'glass', colour: 'red, green', price_inr: 125, quantity: 12, unit: 'piece' },
    warnings: [],
  },
  {
    say: 'Handmade wooden toy, fifteen hundred rupees, two pieces available',
    language: 'en-IN',
    expect: { product_name: 'wooden toy', category: 'toy', material: 'wood', price_inr: 1500, quantity: 2, handmade: true, title_en: 'Wood Toy', title_local: 'Wood Toy' },
    warnings: [],
  },
  {
    say: 'Saade teen sau ka ek kurta, size XL, safed khadi',
    language: 'hi-IN',
    expect: { category: 'clothing', material: 'khadi', colour: 'white', size: 'XL', price_inr: 350, quantity: 1, unit: 'piece' },
    warnings: [],
  },
  {
    say: 'Aam ka achaar, aadha kilo, do sau pachaas rupaye',
    language: 'hi-IN',
    expect: { product_name: 'Aam ka achaar', category: 'food', price_inr: 250, quantity: 500, unit: 'g' },
    warnings: [],
  },
  {
    say: 'Saree ka daam 12 rupaye hai, 6 meter lambi, peeli',
    language: 'hi-IN',
    expect: { category: 'saree', colour: 'yellow', size: '6 m', price_inr: 12 },
    warnings: ['price_too_low', 'missing_required'],
  },
  {
    say: 'Pure silk saree 1.5k mein, 4 available',
    language: 'en-IN',
    expect: { category: 'saree', material: 'silk', price_inr: 1500, quantity: 4 },
    features: ['pure'],
    warnings: [],
  },
  {
    say: 'दो दर्जन मिट्टी के कुल्हड़, तीन सौ रुपये',
    language: 'hi-IN',
    expect: { product_name: 'मिट्टी के कुल्हड़', category: 'pottery', material: 'terracotta', price_inr: 300, quantity: 24, unit: 'piece' },
    warnings: [],
  },
  {
    say: 'ಅರ್ಧ ಕಿಲೋ ಮಾವಿನ ಉಪ್ಪಿನಕಾಯಿ, ಬೆಲೆ ಇನ್ನೂರು ರೂಪಾಯಿ',
    language: 'kn-IN',
    expect: { product_name: 'ಮಾವಿನ ಉಪ್ಪಿನಕಾಯಿ', category: 'food', price_inr: 200, quantity: 500, unit: 'g' },
    warnings: [],
  },
  {
    say: 'Bhaiya yeh jute ka bag hai, rate dedh sau, bees piece pade hain',
    language: 'hi-IN',
    expect: { product_name: 'jute ka bag', category: 'bag', material: 'jute', price_inr: 150, quantity: 20, unit: 'piece' },
    warnings: [],
  },
  {
    say: 'Peetal ki murti, haath se bani, paune do hazaar',
    language: 'hi-IN',
    expect: { product_name: 'Peetal ki murti', category: 'handicraft', material: 'brass', price_inr: 1750, handmade: true, quantity: null },
    warnings: ['missing_required'],
  },
  {
    say: 'Price Rs. 1,200/- only, 10 pcs, cotton kurti',
    language: 'en-IN',
    expect: { category: 'clothing', material: 'cotton', price_inr: 1200, quantity: 10, unit: 'piece' },
    warnings: [],
  },
  {
    say: 'कीमत ₹१२०० है, ५ पीस, नीली सूती साड़ी',
    language: 'hi-IN',
    expect: { product_name: 'नीली सूती साड़ी', category: 'saree', material: 'cotton', colour: 'blue', price_inr: 1200, quantity: 5 },
    warnings: [],
  },
  {
    say: 'ಚನ್ನಪಟ್ಟಣ ಮರದ ಗೊಂಬೆ, ಬೆಲೆ ೫೦೦ ರೂಪಾಯಿ, ಹತ್ತು ಇವೆ',
    language: 'kn-IN',
    expect: { product_name: 'ಚನ್ನಪಟ್ಟಣ ಮರದ ಗೊಂಬೆ', category: 'toy', material: 'wood', price_inr: 500, quantity: 10, title_en: 'Channapatna Wood Toy' },
    warnings: [],
  },
  {
    say: 'Ee laal saari ba, dam baarah sau rupaiya, char go baa',
    language: 'bho-IN',
    expect: { category: 'saree', colour: 'red', price_inr: 1200, quantity: 4, unit: 'piece' },
    warnings: [],
  },
  {
    say: 'Daam pandrah sau kar do, baaki sab same',
    language: 'hi-IN',
    expect: { price_inr: 1500, quantity: null, product_name: null },
    warnings: ['missing_required'],
  },
  {
    say: 'Kal se naya stock aayega, abhi daam bata dunga',
    language: 'hi-IN',
    expect: { product_name: null, category: 'other', price_inr: null, quantity: null },
    warnings: ['missing_required'],
  },
];

describe(`rule-based extraction: ${cases.length} real seller sentences`, () => {
  it.each(cases.map((c) => [c.say, c] as const))('%s', async (_say, c) => {
    const result = await extractListing({ transcript: c.say, language: c.language });
    expect(result.source).toBe('rules');
    expect(result.listing).toMatchObject(c.expect);
    for (const f of c.features ?? []) expect(result.listing.features).toContain(f);
    if (c.warnings) {
      const codes = [...new Set(result.warnings.map((w) => w.code))].sort();
      expect(codes).toEqual([...new Set(c.warnings)].sort());
    }
    // Every listing has usable titles/descriptions in both languages.
    expect(result.listing.title_en.length).toBeGreaterThan(0);
    expect(result.listing.description_local.length).toBeGreaterThan(0);
  });

  it('flags exactly which required fields are missing', async () => {
    const r = await extractListing({ transcript: 'Kal se naya stock aayega, abhi daam bata dunga', language: 'hi-IN' });
    expect(r.warnings.filter((w) => w.code === 'missing_required').map((w) => w.field).sort()).toEqual(['price_inr', 'product_name', 'quantity']);
    expect(r.warnings.every((w) => w.severity === 'error')).toBe(true);
  });

  it('writes the local description in the seller’s script', async () => {
    const kn = await extractListing({ transcript: cases[2].say, language: 'kn-IN' });
    expect(kn.listing.description_local).toMatch(/ಬೆಲೆ ₹1,500/);
    const hi = await extractListing({ transcript: cases[1].say, language: 'hi-IN' });
    expect(hi.listing.description_local).toMatch(/कीमत ₹1,200/);
  });

  it('uses photo attributes only to fill gaps', async () => {
    const r = await extractListing({
      transcript: 'Yeh silk saree hai, do hazaar rupaye, ek piece',
      language: 'hi-IN',
      photo: { colour: 'Maroon', material: 'cotton' },
    });
    expect(r.listing.colour).toBe('maroon'); // not spoken → from photo, lower confidence
    expect(r.listing.field_confidence.colour).toBe(0.5);
    expect(r.listing.material).toBe('silk'); // spoken → photo ignored
  });
});
