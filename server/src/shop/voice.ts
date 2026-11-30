import { NUMBER_WORDS, wordKey } from '../extract/lexicon.ts';
import { normaliseNumbers, tokenize } from '../extract/normalise.ts';
import type { Category } from '../extract/schema.ts';
import { COLOURS, PRODUCT_NOUNS } from '../extract/vocab.ts';

// Parsing of what the seller says during onboarding (name, phone, village) and in My Shop (commands).

// ---------------------------------------------------------------- phone

const ZERO = new Set(['shunya', 'sunya', 'zero', 'jiro', 'शून्य', 'ज़ीरो', 'जीरो', 'ಸೊನ್ನೆ', 'sonne', 'ಶೂನ್ಯ', 'oh'].map(wordKey));
const REPEAT: Record<string, number> = Object.fromEntries(
  [['double', 2], ['dabal', 2], ['डबल', 2], ['ಡಬಲ್', 2], ['triple', 3], ['tripal', 3], ['ट्रिपल', 3], ['ಟ್ರಿಪಲ್', 3]].map(([w, n]) => [wordKey(String(w)), Number(n)]),
);

/**
 * Spoken or typed phone number → 10-digit Indian mobile, or null.
 * Handles digits ("98765 43210", "+91-98765-43210"), digit words in Hindi/Kannada/English
 * ("nau aath saat…", "ಒಂಬತ್ತು ಎಂಟು…"), pairs ("atthanve" = 98) and "double/triple".
 */
export function parsePhone(text: string): string | null {
  let digits = '';
  let repeat = 1;
  for (const t of tokenize(text.replace(/\+/g, ' '))) {
    if (REPEAT[t.key]) {
      repeat = REPEAT[t.key];
      continue;
    }
    let chunk: string | null = null;
    if (t.digits !== null) chunk = t.text.replace(/[^\d०-९೦-೯]/g, '').replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966)).replace(/[೦-೯]/g, (c) => String(c.charCodeAt(0) - 0x0ce6));
    else if (ZERO.has(t.key)) chunk = '0';
    else {
      const w = NUMBER_WORDS.get(t.key);
      if (w?.type === 'unit' && Number.isInteger(w.value) && w.value >= 0 && w.value <= 99) chunk = String(w.value);
    }
    if (chunk === null) continue; // "mera number hai …"
    digits += repeat > 1 && chunk.length === 1 ? chunk.repeat(repeat) : chunk;
    repeat = 1;
  }
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

// ---------------------------------------------------------------- name / village

const NAME_FILLERS = new Set(
  ['mera', 'meraa', 'meri', 'naam', 'nam', 'hai', 'he', 'main', 'mai', 'mein', 'hoon', 'hun', 'hu', 'ji', 'jee',
    'मेरा', 'मेरी', 'नाम', 'है', 'मैं', 'में', 'हूँ', 'हूं', 'जी', 'हमार', 'हमरा', 'बा', 'ह',
    'ನನ್ನ', 'ಹೆಸರು', 'ನಾನು', 'ಇದು', 'ಹೆಸರ', 'my', 'name', 'is', 'i', 'am', 'im', 'this', 'its', 'it', 'called', 'naan', 'nanna', 'hesaru'].map(wordKey),
);
const VILLAGE_FILLERS = new Set(
  [...NAME_FILLERS, 'gaon', 'gaav', 'gav', 'gaanv', 'village', 'se', 'from', 'ka', 'ki', 'rehne', 'rahne', 'wala', 'wali', 'vala', 'vali', 'live', 'in', 'at', 'the',
    'गाँव', 'गांव', 'गाव', 'से', 'का', 'की', 'रहने', 'वाला', 'वाली', 'रहती', 'रहता', 'ಊರು', 'ಗ್ರಾಮ', 'ನಮ್ಮ', 'ನಾವು', 'ooru', 'namma', 'zila', 'jila', 'जिला', 'ज़िला', 'district', 'ಜಿಲ್ಲೆ'].map(wordKey),
);
const KN_FROM = ['ದಿಂದ', 'ನಿಂದ', 'ಇಂದ', 'ಯಿಂದ'];

const titleCase = (w: string) => (/^[a-z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w);

function keepWords(text: string, fillers: Set<string>, stripFrom: boolean): string | null {
  const words: string[] = [];
  for (const t of tokenize(text)) {
    if (t.digits !== null || fillers.has(t.key)) continue;
    let w = t.text;
    if (stripFrom) for (const s of KN_FROM) if (w.endsWith(s) && w.length > s.length + 1) w = w.slice(0, -s.length);
    words.push(titleCase(w));
  }
  const out = words.join(' ').trim().slice(0, 60);
  return out || null;
}

/** "Mera naam Sunita Devi hai" → "Sunita Devi"; "ನನ್ನ ಹೆಸರು ಲಕ್ಷ್ಮಿ" → "ಲಕ್ಷ್ಮಿ". */
export const parseName = (text: string) => keepWords(text, NAME_FILLERS, false);

/** "Main Chiraigaon se hoon" → "Chiraigaon"; "ನಮ್ಮ ಊರು ಮಂಡ್ಯ" → "ಮಂಡ್ಯ". */
export const parseVillage = (text: string) => keepWords(text, VILLAGE_FILLERS, true);

// ---------------------------------------------------------------- shop commands

export interface ItemRef {
  /** Canonical noun ("Saree", "Laddoos") and its category, if the seller named the item */
  noun: { en: string; category: Category } | null;
  colours: string[];
}

export type Command =
  | { intent: 'show_shop' }
  | { intent: 'set_price'; price: number | null; item: ItemRef }
  | { intent: 'sold'; count: number; item: ItemRef }
  | { intent: 'unknown' };

const keys = (words: string[]) => new Set(words.map(wordKey));
const SHOP = keys(['dukaan', 'dukan', 'dookan', 'dukaan', 'दुकान', 'दूकान', 'shop', 'store', 'ಅಂಗಡಿ', 'angadi', 'saamaan', 'saman', 'samaan', 'सामान', 'listing', 'listings']);
const SHOW = keys(['dikhao', 'dikha', 'dikhaiye', 'dikhaao', 'dikhado', 'dekhao', 'kholo', 'दिखाओ', 'दिखा', 'दिखाइए', 'दिखाईए', 'खोलो', 'देखाव', 'देखा', 'show', 'open', 'see', 'ತೋರಿಸು', 'ತೋರಿಸಿ', 'torisu', 'torisi', 'ತೆರೆ']);
const PRICE = keys(['daam', 'dam', 'daama', 'keemat', 'kimat', 'kimmat', 'price', 'rate', 'bhav', 'bhaav', 'दाम', 'कीमत', 'रेट', 'भाव', 'मूल्य', 'ಬೆಲೆ', 'bele', 'ದರ', 'ರೇಟ್']);
const SOLD = keys(['bik', 'bika', 'biki', 'bike', 'bikk', 'bikgaye', 'bech', 'bechi', 'beche', 'becha', 'बिक', 'बिका', 'बिकी', 'बिके', 'बेच', 'बेचा', 'बेची', 'बेचे', 'sold', 'sell',
  'ಮಾರಾಟ', 'ಮಾರಿದೆ', 'ಮಾರಿದ್ದೇನೆ', 'ಮಾರಾಯ್ತು', 'ಮಾರಾಟವಾಯಿತು', 'ಮಾರಾಟವಾಗಿದೆ', 'ಮಾರಿದೆವು', 'maarata', 'maaride']);

/** Understands "mera dukaan dikhao", "saree ka daam 1400 karo", "do bik gaye" (and Hindi/Kannada script, English). */
export function parseCommand(text: string): Command {
  const tokens = tokenize(text);
  const has = (set: Set<string>) => tokens.some((t) => set.has(t.key));

  const item: ItemRef = { noun: null, colours: [] };
  for (const t of tokens) {
    const n = PRODUCT_NOUNS.get(t.key);
    if (n && !item.noun) item.noun = { en: n.en, category: n.category };
    const c = COLOURS.get(t.key);
    if (c && !item.colours.includes(c)) item.colours.push(c);
  }
  const { mentions } = normaliseNumbers(text);

  if (has(PRICE)) {
    const money = mentions.find((m) => m.kind === 'money') ?? mentions.find((m) => m.kind === 'number' && m.value >= 1);
    return { intent: 'set_price', price: money ? money.value : null, item };
  }
  if (has(SOLD)) {
    const n = mentions.find((m) => m.kind === 'number' || m.kind === 'count');
    return { intent: 'sold', count: n && Number.isInteger(n.value) && n.value > 0 ? n.value : 1, item };
  }
  if (has(SHOP) && (has(SHOW) || tokens.length <= 3)) return { intent: 'show_shop' };
  return { intent: 'unknown' };
}
