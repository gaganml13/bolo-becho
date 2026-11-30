import { tokenize } from '../extract/normalise.ts';
import { PRICE_RANGES } from '../extract/sanity.ts';
import type { Listing } from '../extract/schema.ts';
import { PRODUCT_NOUNS } from '../extract/vocab.ts';
import type { ListingRecord, Store } from './store.ts';
import { parseCommand, type ItemRef } from './voice.ts';

export type CommandStatus = 'applied' | 'needs_choice' | 'invalid' | 'not_understood';

export interface CommandResult {
  intent: 'show_shop' | 'set_price' | 'sold' | 'unknown';
  status: CommandStatus;
  /** Why it was not applied: no_price | price_implausible | no_stock | not_counted | not_enough | not_found */
  code?: string;
  /** In the seller's language, for the app to speak */
  reply: string;
  listing?: ListingRecord;
  candidates?: Array<{ id: string; title: string }>;
}

type Lang = 'hi' | 'kn' | 'en';
const langOf = (language: string): Lang => (language.startsWith('kn') ? 'kn' : language.startsWith('en') ? 'en' : 'hi');
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const titleOf = (l: ListingRecord, lang: Lang) => (lang === 'en' ? l.fields.title_en : l.fields.title_local || l.fields.title_en);

const REPLIES = {
  show: { hi: (n: number) => `आपकी दुकान में ${n} सामान हैं।`, kn: (n: number) => `ನಿಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ ${n} ವಸ್ತುಗಳಿವೆ.`, en: (n: number) => `Your shop has ${n} item${n === 1 ? '' : 's'}.` },
  price: {
    hi: (t: string, p: number) => `${t} का दाम ${inr(p)} कर दिया।`,
    kn: (t: string, p: number) => `${t} ಬೆಲೆಯನ್ನು ${inr(p)} ಮಾಡಲಾಗಿದೆ.`,
    en: (t: string, p: number) => `${t}: price set to ${inr(p)}.`,
  },
  sold: {
    hi: (t: string, n: number, left: number) => `${n} बिक ${n === 1 ? 'गया' : 'गए'}। ${t}: ${left ? `अब ${left} बचे हैं।` : 'स्टॉक ख़त्म।'}`,
    kn: (t: string, n: number, left: number) => `${n} ಮಾರಾಟವಾಯಿತು. ${t}: ${left ? `ಇನ್ನು ${left} ಉಳಿದಿವೆ.` : 'ಸ್ಟಾಕ್ ಮುಗಿದಿದೆ.'}`,
    en: (t: string, n: number, left: number) => `${n} sold. ${t}: ${left ? `${left} left.` : 'now out of stock.'}`,
  },
  choose: { hi: 'कौन सा सामान? नीचे से चुनिए।', kn: 'ಯಾವ ವಸ್ತು? ಕೆಳಗಿನಿಂದ ಆಯ್ಕೆ ಮಾಡಿ.', en: 'Which item? Pick one below.' },
  notFound: { hi: 'यह सामान आपकी दुकान में नहीं मिला।', kn: 'ಈ ವಸ್ತು ನಿಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ ಸಿಗಲಿಲ್ಲ.', en: "That item isn't in your shop." },
  empty: { hi: 'आपकी दुकान में अभी कोई सामान नहीं है।', kn: 'ನಿಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ ಇನ್ನೂ ಯಾವ ವಸ್ತುವೂ ಇಲ್ಲ.', en: 'Your shop has no items yet.' },
  noPrice: { hi: 'नया दाम सुनाई नहीं दिया, फिर से बोलिए।', kn: 'ಹೊಸ ಬೆಲೆ ಕೇಳಿಸಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ.', en: "I didn't catch the new price, please say it again." },
  implausible: {
    hi: (p: number) => `${inr(p)} इस सामान के लिए ठीक नहीं लगता, फिर से बोलिए।`,
    kn: (p: number) => `${inr(p)} ಈ ವಸ್ತುವಿಗೆ ಸರಿ ಅನಿಸುತ್ತಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ.`,
    en: (p: number) => `${inr(p)} doesn't look right for this item, please say it again.`,
  },
  notCounted: { hi: 'इस सामान का स्टॉक गिनती में नहीं है।', kn: 'ಈ ವಸ್ತುವಿನ ಸ್ಟಾಕ್ ಎಣಿಕೆಯಲ್ಲಿಲ್ಲ.', en: "This item's stock isn't counted in pieces." },
  notEnough: {
    hi: (t: string, left: number) => `${t}: सिर्फ़ ${left} बचे थे।`,
    kn: (t: string, left: number) => `${t}: ಕೇವಲ ${left} ಉಳಿದಿದ್ದವು.`,
    en: (t: string, left: number) => `${t}: only ${left} left.`,
  },
  unknown: {
    hi: 'समझ नहीं आया। ऐसे बोलिए: "साड़ी का दाम 1400 करो" या "दो बिक गए"।',
    kn: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೀಗೆ ಹೇಳಿ: "ಸೀರೆ ಬೆಲೆ 1400 ಮಾಡಿ" ಅಥವಾ "ಎರಡು ಮಾರಾಟವಾಯಿತು".',
    en: 'Sorry, I didn\'t get that. Try "saree price 1400" or "two sold".',
  },
};

/** The product noun a listing is about ("Saree"), read from its name/title words. */
export function nounOf(l: Listing): string | null {
  for (const text of [l.product_name, l.title_local, l.title_en]) {
    if (!text) continue;
    for (const t of tokenize(text)) {
      const n = PRODUCT_NOUNS.get(t.key);
      if (n) return n.en;
    }
  }
  return null;
}

/** Narrows the seller's listings to the one the command is about. */
export function resolveTarget(listings: ListingRecord[], ref: ItemRef, focusedId?: string): ListingRecord[] {
  let c = listings;
  if (ref.noun) {
    const byNoun = c.filter((l) => nounOf(l.fields) === ref.noun!.en);
    c = byNoun.length ? byNoun : c.filter((l) => l.fields.category === ref.noun!.category);
  }
  if (ref.colours.length) {
    const byColour = c.filter((l) => ref.colours.some((col) => (l.fields.colour ?? '').toLowerCase().includes(col)));
    if (byColour.length) c = byColour;
  }
  const focused = focusedId ? c.find((l) => l.id === focusedId) : undefined;
  return focused ? [focused] : c;
}

/** Replaces the old price in generated descriptions so they don't contradict the new one. */
export function repriceText(s: string, oldP: number, newP: number): string {
  const forms = [inr(oldP), `₹${oldP}`, `Rs. ${oldP}`, `Rs ${oldP}`, `${oldP} रुपये`, `${oldP} ರೂಪಾಯಿ`];
  let out = s;
  for (const f of forms) out = out.split(f).join(f.startsWith('₹') ? inr(newP) : f.replace(String(oldP), String(newP)));
  return out;
}

export function runCommand(store: Store, sellerId: string, input: { text: string; language: string; listing_id?: string }): CommandResult {
  const lang = langOf(input.language);
  const cmd = parseCommand(input.text);
  const listings = store.listingsForSeller(sellerId);

  if (cmd.intent === 'unknown') return { intent: 'unknown', status: 'not_understood', reply: REPLIES.unknown[lang] };
  if (cmd.intent === 'show_shop') {
    return { intent: 'show_shop', status: 'applied', reply: listings.length ? REPLIES.show[lang](listings.length) : REPLIES.empty[lang] };
  }

  if (!listings.length) return { intent: cmd.intent, status: 'invalid', code: 'not_found', reply: REPLIES.empty[lang] };
  const named = Boolean(cmd.item.noun || cmd.item.colours.length);
  const matches = resolveTarget(listings, cmd.item, input.listing_id);
  if (named && !matches.length) return { intent: cmd.intent, status: 'invalid', code: 'not_found', reply: REPLIES.notFound[lang] };
  if (matches.length !== 1) {
    return {
      intent: cmd.intent,
      status: 'needs_choice',
      reply: REPLIES.choose[lang],
      candidates: matches.map((l) => ({ id: l.id, title: titleOf(l, lang) })),
    };
  }
  const target = matches[0];
  const f = target.fields;
  const title = titleOf(target, lang);

  if (cmd.intent === 'set_price') {
    if (cmd.price === null) return { intent: 'set_price', status: 'invalid', code: 'no_price', reply: REPLIES.noPrice[lang], listing: target };
    const [min, max] = PRICE_RANGES[f.category];
    if (cmd.price < min || cmd.price > max) {
      return { intent: 'set_price', status: 'invalid', code: 'price_implausible', reply: REPLIES.implausible[lang](cmd.price), listing: target };
    }
    const old = f.price_inr;
    const fields: Listing = {
      ...f,
      price_inr: cmd.price,
      description_en: old !== null ? repriceText(f.description_en, old, cmd.price) : f.description_en,
      description_local: old !== null ? repriceText(f.description_local, old, cmd.price) : f.description_local,
      field_confidence: { ...f.field_confidence, price_inr: 1 },
    };
    const listing = store.updateListing(target.id, { fields });
    return { intent: 'set_price', status: 'applied', reply: REPLIES.price[lang](title, cmd.price), listing };
  }

  // sold
  if (f.quantity === null) return { intent: 'sold', status: 'invalid', code: 'no_stock', reply: REPLIES.notCounted[lang], listing: target };
  if (f.unit && ['g', 'kg', 'ml', 'litre', 'metre'].includes(f.unit)) {
    // For loose goods `quantity` is the pack size, not a stock count.
    return { intent: 'sold', status: 'invalid', code: 'not_counted', reply: REPLIES.notCounted[lang], listing: target };
  }
  if (cmd.count > f.quantity) {
    return { intent: 'sold', status: 'invalid', code: 'not_enough', reply: REPLIES.notEnough[lang](title, f.quantity), listing: target };
  }
  const left = f.quantity - cmd.count;
  const listing = store.updateListing(target.id, { fields: { ...f, quantity: left } });
  return { intent: 'sold', status: 'applied', reply: REPLIES.sold[lang](title, cmd.count, left), listing };
}
