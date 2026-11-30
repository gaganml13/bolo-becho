import { wordKey } from './lexicon.ts';
import { normaliseNumbers, tokenize, type NumberMention, type Normalised } from './normalise.ts';
import { categoryForItem, colourLabel, itemLabel, photoCategory, type Confirmed } from './photo.ts';
import type { Category, Listing, PhotoAttributes, Unit } from './schema.ts';
import {
  COLOURS,
  FEATURES,
  HANDMADE_CUES,
  MATERIALS,
  NAME_DESCRIPTORS,
  NAME_LINKERS,
  PRODUCT_NOUNS,
  SIZE_WORDS,
  STYLES,
  type ProductNoun,
} from './vocab.ts';

// Rule-based extractor: used when there is no LLM key, and as the safety net when the LLM fails.

const cap = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

function findPhrase(keys: string[], phrase: string[]): number {
  outer: for (let i = 0; i + phrase.length <= keys.length; i++) {
    for (let k = 0; k < phrase.length; k++) if (keys[i + k] !== phrase[k]) continue outer;
    return i;
  }
  return -1;
}

function unitFor(m: NumberMention): Unit | null {
  switch (m.unit) {
    case 'g':
      return 'g';
    case 'ml':
      return 'ml';
    case 'm':
      return 'metre';
    case 'piece':
    case 'set':
    case 'pair':
    case 'box':
      return m.unit;
    default:
      return null;
  }
}

export interface RuleResult {
  listing: Listing;
  normalised: Normalised;
}

export function extractWithRules(transcript: string, language: string, photo?: PhotoAttributes, confirmed: Confirmed = {}): RuleResult {
  const normalised = normaliseNumbers(transcript);
  const { mentions } = normalised;
  const tokens = tokenize(transcript);
  const keys = tokens.map((t) => t.key);

  // ---- product noun → category + name ----
  let nounIdx = -1;
  let noun: ProductNoun | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const p = PRODUCT_NOUNS.get(keys[i]);
    if (p) {
      nounIdx = i;
      noun = p;
      break;
    }
  }

  const colours: string[] = [];
  let material: string | null = null;
  let style: string | null = null;
  for (const k of keys) {
    const c = COLOURS.get(k);
    if (c && !colours.includes(c)) colours.push(c);
    material ??= MATERIALS.get(k) ?? null;
    style ??= STYLES.get(k) ?? null;
  }

  let productName: string | null = null;
  if (nounIdx >= 0) {
    // Walk back over descriptive words: "laal banarasi silk dupatta", "mitti ke diye", "aam ka achaar".
    let first = nounIdx;
    for (let i = nounIdx - 1; i >= 0 && nounIdx - i <= 4; i--) {
      const k = keys[i];
      const gap = transcript.slice(tokens[i].end, tokens[i + 1].start);
      if (/[,.;।!?]/.test(gap)) break;
      if (COLOURS.has(k) || MATERIALS.has(k) || STYLES.has(k) || NAME_DESCRIPTORS.has(k)) first = i;
      else if (NAME_LINKERS.has(k) && i > 0 && (MATERIALS.has(keys[i - 1]) || NAME_DESCRIPTORS.has(keys[i - 1]) || COLOURS.has(keys[i - 1]))) continue;
      else break;
    }
    // A second noun of the same category right after ("jhola bag").
    let last = nounIdx;
    if (PRODUCT_NOUNS.get(keys[nounIdx + 1])?.category === noun!.category) last = nounIdx + 1;
    productName = transcript.slice(tokens[first].start, tokens[last].end);
  }

  let category: Category = noun?.category ?? photoCategory(photo) ?? 'other';
  let nounEn = noun?.en ?? (category === 'other' ? 'Handmade Item' : cap(category.replace('_', ' ')));

  // ---- the seller's answer to a photo-conflict question overrides what they said ----
  // The spoken word in the seller's phrase is swapped for the confirmed one: the local word when they spoke in
  // native script ("लाल दुपट्टा" → "नीला दुपट्टा"), English when the transcript is romanised ("laal" → "blue").
  const isLatin = (w: string) => /^[\x20-\x7E]+$/.test(w);
  const swap = (word: string, english: string, local: string) => {
    if (productName) productName = productName.replace(word, isLatin(word) ? english : local);
  };
  let colourConfirmed = false;
  if (confirmed.colour) {
    const c = confirmed.colour.toLowerCase();
    for (const k of colours) {
      const said = tokens.find((t) => COLOURS.get(t.key) === k);
      if (said) swap(said.text, c, colourLabel(language, c));
    }
    colours.splice(0, colours.length, c);
    colourConfirmed = true;
  }
  if (confirmed.item_type) {
    const it = confirmed.item_type.toLowerCase();
    category = categoryForItem(it) ?? 'other';
    nounEn = cap(it);
    if (nounIdx >= 0) swap(tokens[nounIdx].text, it, itemLabel(language, it));
    else productName = isLatin(transcript) || language.startsWith('en') ? it : itemLabel(language, it);
  }

  // ---- size ----
  let size: string | null = null;
  const sizeMatch = transcript.match(/\b(XXXL|XXL|XL|L|M|S|XS)\b/);
  const sizeCue = keys.findIndex((k) => k === 'size' || k === wordKey('साइज़') || k === 'ಸೈಜ್');
  if (sizeMatch && (sizeCue >= 0 || /\b(XXXL|XXL|XL|XS)\b/.test(transcript))) size = sizeMatch[1];
  else if (findPhrase(keys, ['free', 'size']) >= 0) size = 'free size';
  else {
    const len = mentions.find((m) => m.kind === 'length');
    if (len) size = len.unit === 'inch' ? `${len.value} inch` : `${len.value} m`;
    else for (const k of keys) if (SIZE_WORDS.has(k)) { size = SIZE_WORDS.get(k)!; break; }
  }

  // ---- price ----
  const money = mentions.filter((m) => m.kind === 'money');
  let price: number | null = null;
  let priceConf = 0;
  const cued = money.find((m) => m.priceCue);
  if (cued) {
    price = cued.value;
    priceConf = 0.9;
  } else if (money.length) {
    price = money[0].value;
    priceConf = 0.85;
  } else {
    // "1.5k mein", "paune do hazaar" with no currency word: the largest plain number ≥ 10.
    const plain = mentions.filter((m) => m.kind === 'number' && m.value >= 10);
    if (plain.length) {
      price = Math.max(...plain.map((m) => m.value));
      priceConf = 0.5;
    }
  }

  // ---- quantity ----
  let quantity: number | null = null;
  let unit: Unit | null = null;
  let qtyConf = 0;
  const counts = mentions.filter((m) => m.kind === 'count');
  const stockCount = counts.find((m) => m.stock) ?? [...counts].reverse().find((m) => m.unit !== 'box' || counts.length === 1);
  if (stockCount) {
    quantity = stockCount.value;
    unit = unitFor(stockCount);
    qtyConf = stockCount.stock ? 0.85 : 0.75;
  } else {
    // "ek kurta", "do saree": a bare number right before the product noun.
    const beforeNoun = mentions.find(
      (m) => m.kind === 'number' && nounIdx >= 0 && tokens[nounIdx].start > m.end &&
        !/[,.;।]/.test(transcript.slice(m.end, tokens[nounIdx].start)) &&
        tokens.filter((t) => t.start >= m.end && t.end <= tokens[nounIdx].start).length <= 1 && Number.isInteger(m.value) && m.value < 1000,
    );
    const pack = mentions.find((m) => m.kind === 'weight' || m.kind === 'volume');
    if (beforeNoun) {
      quantity = beforeNoun.value;
      unit = 'piece';
      qtyConf = 0.6;
    } else if (pack) {
      quantity = pack.value;
      unit = unitFor(pack);
      qtyConf = 0.7;
    }
  }
  if (price !== null && quantity === price && priceConf <= 0.5) {
    price = null; // the same plain number can't be both
    priceConf = 0;
  }

  // ---- features / handmade ----
  const features: string[] = [];
  for (const [label, phrases] of FEATURES) {
    if (phrases.some((p) => findPhrase(keys, p.map(wordKey)) >= 0)) features.push(label);
  }
  const handmade = HANDMADE_CUES.some((p) => findPhrase(keys, p) >= 0) ? true : null;
  if (handmade && !features.includes('handmade') && !features.includes('handwoven')) features.unshift('handmade');

  // ---- photo fills gaps only ----
  let colourConf = colourConfirmed ? 0.95 : colours.length ? 0.85 : 0;
  let materialConf = material ? 0.85 : 0;
  if (!colours.length && photo?.colour) {
    colours.push(photo.colour.toLowerCase());
    colourConf = 0.5;
  }
  if (!material && photo?.material) {
    material = photo.material.toLowerCase();
    materialConf = 0.5;
  }
  const colour = colours.length ? colours.slice(0, 2).join(', ') : null;

  // ---- titles & descriptions ----
  const titleEn = [colours[0] && cap(colours[0]), style, material && cap(material), nounEn].filter(Boolean).join(' ').slice(0, 80);
  const lang = language.split('-')[0];
  const titleLocal = lang === 'en' ? titleEn : productName ?? titleEn;
  const descriptionEn = describeEn({ titleEn, handmade, features, price, quantity, unit });
  const descriptionLocal = lang === 'en' ? descriptionEn : describeLocal(lang, { titleLocal, handmade, price, quantity, unit }) ?? descriptionEn;

  const listing: Listing = {
    product_name: productName,
    category,
    material,
    colour,
    size,
    price_inr: price,
    quantity,
    unit,
    features,
    handmade,
    title_en: titleEn,
    title_local: titleLocal,
    description_en: descriptionEn,
    description_local: descriptionLocal,
    field_confidence: {
      product_name: productName ? 0.7 : 0,
      category: confirmed.item_type ? 0.95 : noun ? 0.8 : category !== 'other' ? 0.5 : 0.2,
      material: materialConf,
      colour: colourConf,
      size: size ? 0.75 : 0,
      price_inr: priceConf,
      quantity: qtyConf,
      unit: unit ? qtyConf : 0,
      handmade: handmade ? 0.8 : 0,
    },
  };
  return { listing, normalised };
}

interface DescInput {
  handmade: boolean | null;
  price: number | null;
  quantity: number | null;
  unit: Unit | null;
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const qtyText = (q: number, u: Unit | null) => (u === 'g' || u === 'ml' ? `${q} ${u}` : `${q} ${u ?? 'piece'}${q === 1 || u === 'dozen' ? '' : 's'}`);

function describeEn(d: DescInput & { titleEn: string; features: string[] }): string {
  const extras = d.features.filter((f) => f !== 'handmade' && f !== 'handwoven');
  let s = `${d.handmade ? 'Handmade ' : ''}${d.titleEn.toLowerCase()}`;
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (extras.length) s += ` with ${extras.join(', ')}`;
  s += '.';
  if (d.price !== null) s += ` Price ${inr(d.price)}.`;
  if (d.quantity !== null) s += d.unit === 'g' || d.unit === 'ml' ? ` Pack of ${qtyText(d.quantity, d.unit)}.` : ` ${qtyText(d.quantity, d.unit)} available.`;
  return s;
}

function describeLocal(lang: string, d: DescInput & { titleLocal: string }): string | null {
  const q = d.quantity !== null ? (d.unit === 'g' || d.unit === 'ml' ? `${d.quantity} ${d.unit}` : String(d.quantity)) : null;
  if (lang === 'hi' || lang === 'bho') {
    let s = `${d.titleLocal}${d.handmade ? ', हाथ से बना' : ''}।`;
    if (d.price !== null) s += ` कीमत ${inr(d.price)}।`;
    if (q) s += d.unit === 'g' || d.unit === 'ml' ? ` पैक: ${q}।` : ` उपलब्ध: ${q}।`;
    return s;
  }
  if (lang === 'kn') {
    let s = `${d.titleLocal}${d.handmade ? ', ಕೈಯಿಂದ ಮಾಡಿದ್ದು' : ''}.`;
    if (d.price !== null) s += ` ಬೆಲೆ ${inr(d.price)}.`;
    if (q) s += d.unit === 'g' || d.unit === 'ml' ? ` ಪ್ಯಾಕ್: ${q}.` : ` ಲಭ್ಯ: ${q}.`;
    return s;
  }
  return null;
}
