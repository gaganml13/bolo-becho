import { tokenize } from './normalise.ts';
import { CATEGORIES, type Category, type PhotoAttributes } from './schema.ts';
import { COLOURS, PRODUCT_NOUNS } from './vocab.ts';
import { wordKey } from './lexicon.ts';

// Compares what the seller said with what the photo classifier saw, and phrases the follow-up
// question ("आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?") in the seller's language.

export interface PhotoConflict {
  field: 'colour' | 'item';
  /** value: canonical English colour or category; word: as the seller said it; label: in the seller's language */
  spoken: { value: string; word: string; label: string };
  /** value: the classifier's colour or item_type (send back as `confirmed` if the seller picks it) */
  photo: { value: string; label: string };
  question: string;
}

export interface Confirmed {
  colour?: string;
  item_type?: string;
}

/** English nouns a photo classifier tends to use that the seller vocabulary doesn't cover. */
const PHOTO_NOUNS: Record<string, Category> = {
  sari: 'saree', scarf: 'dupatta', stole: 'clothing', shawl: 'clothing', kurti: 'clothing', top: 'clothing', blouse: 'clothing',
  tote: 'bag', handbag: 'bag', clutch: 'bag', pouch: 'bag', wallet: 'bag', backpack: 'bag',
  earring: 'jewellery', earrings: 'jewellery', jhumka: 'jewellery', pendant: 'jewellery', bracelet: 'jewellery', jewellery: 'jewellery', jewelry: 'jewellery',
  vase: 'pottery', bowl: 'pottery', cup: 'pottery', plate: 'pottery', planter: 'pottery', diya: 'pottery', lamp: 'home_decor',
  'wall hanging': 'home_decor', frame: 'home_decor', cushion: 'home_decor', rug: 'home_decor', durrie: 'home_decor',
  figurine: 'handicraft', sculpture: 'handicraft', basket: 'handicraft',
  doll: 'toy', toy: 'toy', puppet: 'toy',
  sweets: 'food', laddoo: 'food', pickle: 'food', jar: 'food', snacks: 'food', spices: 'food',
};

/** Maps the classifier's item_type ("jhola bag", "tote") to a listing category. */
export function categoryForItem(itemType: string | undefined | null): Category | null {
  if (!itemType) return null;
  const s = itemType.toLowerCase().trim();
  if ((CATEGORIES as readonly string[]).includes(s)) return s as Category;
  if (PHOTO_NOUNS[s]) return PHOTO_NOUNS[s];
  // Last word is usually the head noun: "jhola bag", "silk saree", "brass lamp".
  for (const w of s.split(/\s+/).reverse()) {
    const hit = PRODUCT_NOUNS.get(wordKey(w))?.category ?? PHOTO_NOUNS[w] ?? PHOTO_NOUNS[w.replace(/s$/, '')];
    if (hit) return hit;
  }
  return null;
}

export function photoCategory(photo: PhotoAttributes | undefined): Category | null {
  if (!photo) return null;
  if (photo.category && (CATEGORIES as readonly string[]).includes(photo.category)) return photo.category as Category;
  return categoryForItem(photo.item_type ?? photo.category);
}

// ---- colour closeness: lighting and camera white balance blur these, so they never trigger a question ----

const NEAR: Array<[string, string]> = [
  ['red', 'maroon'], ['red', 'pink'], ['red', 'orange'], ['maroon', 'purple'], ['maroon', 'brown'], ['pink', 'purple'],
  ['orange', 'yellow'], ['orange', 'golden'], ['yellow', 'golden'], ['golden', 'brown'], ['golden', 'beige'],
  ['brown', 'beige'], ['beige', 'white'], ['white', 'silver'], ['white', 'grey'], ['grey', 'silver'], ['grey', 'black'],
  ['blue', 'purple'], ['blue', 'green'], ['blue', 'grey'],
];
const nearSet = new Set(NEAR.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
export const coloursCompatible = (a: string, b: string) => a === b || nearSet.has(`${a}|${b}`);

/** Categories a photo classifier easily confuses with each other (a folded saree looks like a dupatta). */
const ITEM_GROUPS: Category[][] = [['saree', 'dupatta', 'clothing'], ['pottery', 'home_decor', 'handicraft'], ['toy', 'handicraft']];
export function itemsCompatible(a: Category, b: Category): boolean {
  if (a === b || a === 'other' || b === 'other') return true;
  return ITEM_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

// ---- localisation ----

type Lang = 'hi' | 'kn' | 'en';
const langOf = (language: string): Lang => {
  const l = language.split('-')[0];
  return l === 'kn' ? 'kn' : l === 'en' ? 'en' : 'hi'; // Bhojpuri shares Hindi words and script
};

export const COLOUR_LABELS: Record<Lang, Record<string, string>> = {
  hi: {
    red: 'लाल', maroon: 'मैरून', pink: 'गुलाबी', orange: 'नारंगी', yellow: 'पीला', golden: 'सुनहरा', green: 'हरा', blue: 'नीला',
    purple: 'बैंगनी', brown: 'भूरा', beige: 'बादामी', white: 'सफ़ेद', grey: 'स्लेटी', black: 'काला', silver: 'चाँदी जैसा', multicolour: 'रंग-बिरंगा',
  },
  kn: {
    red: 'ಕೆಂಪು', maroon: 'ಕಡುಕೆಂಪು', pink: 'ಗುಲಾಬಿ', orange: 'ಕಿತ್ತಳೆ', yellow: 'ಹಳದಿ', golden: 'ಚಿನ್ನದ ಬಣ್ಣ', green: 'ಹಸಿರು', blue: 'ನೀಲಿ',
    purple: 'ನೇರಳೆ', brown: 'ಕಂದು', beige: 'ತಿಳಿ ಕಂದು', white: 'ಬಿಳಿ', grey: 'ಬೂದು', black: 'ಕಪ್ಪು', silver: 'ಬೆಳ್ಳಿ ಬಣ್ಣ', multicolour: 'ಬಣ್ಣಬಣ್ಣದ',
  },
  en: {},
};

/** [label, feminine?] — Hindi verb agreement in the question ("दिख रहा/रही है"). */
export const ITEM_LABELS: Record<Lang, Record<Category, [string, boolean]>> = {
  hi: {
    saree: ['साड़ी', true], dupatta: ['दुपट्टा', false], clothing: ['कपड़ा', false], bag: ['बैग', false], jewellery: ['गहना', false],
    pottery: ['मिट्टी का बर्तन', false], home_decor: ['सजावट का सामान', false], handicraft: ['हस्तशिल्प', false], toy: ['खिलौना', false],
    food: ['खाने का सामान', false], other: ['कुछ और', false],
  },
  kn: {
    saree: ['ಸೀರೆ', false], dupatta: ['ದುಪಟ್ಟಾ', false], clothing: ['ಬಟ್ಟೆ', false], bag: ['ಬ್ಯಾಗ್', false], jewellery: ['ಆಭರಣ', false],
    pottery: ['ಮಣ್ಣಿನ ಪಾತ್ರೆ', false], home_decor: ['ಅಲಂಕಾರದ ವಸ್ತು', false], handicraft: ['ಕರಕುಶಲ ವಸ್ತು', false], toy: ['ಆಟಿಕೆ', false],
    food: ['ತಿನಿಸು', false], other: ['ಬೇರೆ ವಸ್ತು', false],
  },
  en: {
    saree: ['saree', false], dupatta: ['dupatta', false], clothing: ['clothing', false], bag: ['bag', false], jewellery: ['jewellery', false],
    pottery: ['pottery', false], home_decor: ['home decor', false], handicraft: ['handicraft', false], toy: ['toy', false],
    food: ['food item', false], other: ['something else', false],
  },
};

const SCRIPT: Record<Lang, RegExp> = { hi: /[ऀ-ॿ]/, kn: /[ಀ-೿]/, en: /^[\x20-\x7E]+$/ };

/** The seller's own word when it is already in their script ("लाल", "ಕೆಂಪು"), else the dictionary label. */
const spokenLabel = (lang: Lang, word: string, fallback: string) =>
  lang === 'en' ? fallback : SCRIPT[lang].test(word) ? word : fallback;

export const colourLabel = (language: string, colour: string) => COLOUR_LABELS[langOf(language)][colour] ?? colour;

export function itemLabel(language: string, itemType: string): string {
  const lang = langOf(language);
  if (lang === 'en') return itemType;
  const cat = categoryForItem(itemType);
  return cat ? ITEM_LABELS[lang][cat][0] : itemType;
}

function question(language: string, spoken: string, photo: string, feminine: boolean): string {
  const l = language.split('-')[0];
  if (l === 'kn') return `ನೀವು ${spoken} ಅಂದಿರಿ, ಆದರೆ ಫೋಟೋದಲ್ಲಿ ${photo} ಕಾಣುತ್ತಿದೆ. ಯಾವುದು ಸರಿ?`;
  if (l === 'en') return `You said ${spoken}, but the photo shows ${photo}. Which one is right?`;
  if (l === 'bho') return `रउआ ${spoken} बोलनी, बाकिर फोटो में ${photo} लउकत बा। कवन सही बा?`;
  return `आपने ${spoken} बोला, फ़ोटो में ${photo} दिख ${feminine ? 'रही' : 'रहा'} है। कौन सा सही है?`;
}

// ---- detection ----

export interface SpokenAttributes {
  colours: Array<{ value: string; word: string }>;
  item: { category: Category; word: string } | null;
}

export function spokenAttributes(transcript: string): SpokenAttributes {
  const colours: SpokenAttributes['colours'] = [];
  let item: SpokenAttributes['item'] = null;
  for (const t of tokenize(transcript)) {
    const c = COLOURS.get(t.key);
    if (c && !colours.some((x) => x.value === c)) colours.push({ value: c, word: t.text });
    const n = PRODUCT_NOUNS.get(t.key);
    if (n && !item) item = { category: n.category, word: t.text };
  }
  return { colours, item };
}

/**
 * A conflict needs both sides: the seller named a colour/item and the photo clearly shows a different one.
 * Fields the seller already settled (`confirmed`) are never asked again.
 */
export function detectPhotoConflicts(
  transcript: string,
  language: string,
  photo: PhotoAttributes | undefined,
  confirmed: Confirmed = {},
): PhotoConflict[] {
  if (!photo) return [];
  const lang = langOf(language);
  const said = spokenAttributes(transcript);
  const out: PhotoConflict[] = [];

  const seen = photo.colour?.toLowerCase().trim();
  if (!confirmed.colour && seen && seen !== 'multicolour' && said.colours.length && !said.colours.some((c) => coloursCompatible(c.value, seen))) {
    const s = said.colours[0];
    const spoken = { value: s.value, word: s.word, label: spokenLabel(lang, s.word, colourLabel(language, s.value)) };
    const photoSide = { value: seen, label: colourLabel(language, seen) };
    out.push({ field: 'colour', spoken, photo: photoSide, question: question(language, spoken.label, photoSide.label, false) });
  }

  const seenCat = photoCategory(photo);
  if (!confirmed.item_type && said.item && seenCat && !itemsCompatible(said.item.category, seenCat)) {
    const [catLabel] = ITEM_LABELS[lang][said.item.category];
    const spoken = { value: said.item.category, word: said.item.word, label: spokenLabel(lang, said.item.word, catLabel) };
    const photoValue = photo.item_type ?? seenCat;
    const [photoLabel, fem] = lang === 'en' ? [photoValue, false] : ITEM_LABELS[lang][seenCat];
    out.push({ field: 'item', spoken, photo: { value: photoValue, label: photoLabel }, question: question(language, spoken.label, photoLabel, fem) });
  }
  return out;
}
