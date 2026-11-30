import {
  AMBIGUOUS,
  FILLERS,
  JOINERS,
  KANNADA_SUFFIXES,
  NUMBER_WORDS,
  PRICE_CUES,
  STOCK_CUES,
  UNIT_WORDS,
  VERB_BEFORE_DO,
  wordKey,
  type CanonicalUnit,
  type NumberWord,
  type UnitKind,
  type UnitWord,
} from './lexicon.ts';

export interface NumberMention {
  /** money (INR) | weight (g) | volume (ml) | length (m or inch) | count | number (no unit/context) */
  kind: UnitKind | 'number';
  /** Value in the canonical unit: rupees, grams, ml, metres, or item count (dozen already × 12) */
  value: number;
  unit: CanonicalUnit | null;
  /** The words as spoken, e.g. "barah sau rupaye" */
  raw: string;
  start: number;
  end: number;
  /** A stock cue ("available", "hain", "ಇವೆ") sits right next to it */
  stock: boolean;
  /** A price cue ("daam", "keemat", "ಬೆಲೆ", "price") sits right before it */
  priceCue: boolean;
}

export interface Normalised {
  /** Transcript with spoken numbers/units rewritten canonically: "keemat ₹1200, 3 piece hain" */
  text: string;
  mentions: NumberMention[];
}

interface Token {
  text: string;
  key: string;
  start: number;
  end: number;
  digits: number | null;
}

const CLAUSE_BREAK = /[,.;:!?।|\n]/;
const TOKEN_RE =/₹|\p{Nd}[\p{Nd},]*(?:\.\p{Nd}+)?|[\p{L}\p{M}‌‍]+/gu;

function toAsciiDigits(s: string): string {
  return s.replace(/[०-९೦-೯]/g, (ch) => {
    const c = ch.charCodeAt(0);
    return String(c >= 0x0ce6 ? c - 0x0ce6 : c - 0x0966);
  });
}

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    const raw = m[0];
    const start = m.index!;
    let digits: number | null = null;
    if (/^\p{Nd}/u.test(raw)) {
      const n = Number.parseFloat(toAsciiDigits(raw).replace(/,/g, ''));
      digits = Number.isFinite(n) ? n : null;
    }
    out.push({ text: raw, key: wordKey(raw), start, end: start + raw.length, digits });
  }
  return out;
}

const isKannadaScript = (s: string) => /[ಀ-೿]/.test(s);

/** Exact lookup, then with a Kannada case suffix removed ("ಸಾವಿರಕ್ಕೆ" → "ಸಾವಿರ"). */
function lookup<T>(map: Map<string, T>, key: string): T | undefined {
  const hit = map.get(key);
  if (hit !== undefined) return hit;
  for (const suf of KANNADA_SUFFIXES) {
    if (!key.endsWith(suf)) continue;
    const stem = key.slice(0, -suf.length);
    // Romanised suffixes only on long stems, so "soda" never becomes so(100)+da.
    if (!isKannadaScript(suf) && stem.length < 5) continue;
    const v = map.get(stem);
    if (v !== undefined) return v;
  }
  return undefined;
}

const numberWord = (t: Token | undefined) => (t ? lookup(NUMBER_WORDS, t.key) : undefined);
const unitWord = (t: Token | undefined): UnitWord | undefined => (t ? lookup(UNIT_WORDS, t.key) : undefined);
const isFiller = (t: Token | undefined) => !!t && FILLERS.has(t.key);

type Piece = { kind: 'digits'; value: number } | { kind: 'word'; word: NumberWord };

export function normaliseNumbers(text: string): Normalised {
  const tokens = tokenize(text);
  const mentions: NumberMention[] = [];

  /** Is tokens[i] a number in this context? */
  const pieceAt = (i: number, inRun: boolean): Piece | null => {
    const t = tokens[i];
    if (!t) return null;
    if (t.digits !== null) return { kind: 'digits', value: t.digits };
    const w = numberWord(t);
    if (!w) return null;
    if (!AMBIGUOUS.has(t.key)) return { kind: 'word', word: w };

    const prev = tokens[i - 1];
    const next = tokens[i + 1];
    const prevNumeric = inRun;
    const nextIsNumericContext =
      !!next && (numberWord(next)?.type === 'mult' || !!unitWord(next) || next.digits !== null);

    if (t.key === 'k') return prev && prev.digits !== null && prev.end === t.start ? { kind: 'word', word: w } : null;
    if (t.key === 'do' || t.key === wordKey('दो')) {
      if (prev && VERB_BEFORE_DO.has(prev.key)) return null;
      if (!next) return null; // sentence-final "... do" is a verb
      return { kind: 'word', word: w };
    }
    if (['kaal', 'kaalu', 'pao', 'pav', 'aadhi', 'adhi'].includes(t.key)) {
      return next && unitWord(next) ? { kind: 'word', word: w } : null;
    }
    if (['so', 'saw'].includes(t.key)) return prevNumeric ? { kind: 'word', word: w } : null;
    if (t.key === 'saath' && prev && ['ke', 'ek', 'ki', 'sath'].includes(prev.key)) return null;
    const prevPriceCue = !!prev && PRICE_CUES.has(prev.key);
    const nextStock = !!next && STOCK_CUES.has(next.key);
    return prevNumeric || nextIsNumericContext || prevPriceCue || nextStock ? { kind: 'word', word: w } : null;
  };

  let i = 0;
  while (i < tokens.length) {
    const first = pieceAt(i, false);
    if (!first) {
      i++;
      continue;
    }

    let total = 0;
    let current = 0;
    let pending: number | null = null;
    let last: { type: 'digits' | 'unit' | 'mult' | 'frac'; value: number } | null = null;
    let hasNumber = false;
    let j = i;

    while (j < tokens.length) {
      // A comma or full stop ends the number: "ಎರಡು ಸಾವಿರ, ಮೂರು ಇವೆ" is 2000 and 3, not 2003.
      if (j > i && CLAUSE_BREAK.test(text.slice(tokens[j - 1].end, tokens[j].start))) break;
      let piece = pieceAt(j, last !== null);
      if (!piece && last && JOINERS.has(tokens[j].key) && pieceAt(j + 1, true)) {
        j++;
        piece = pieceAt(j, true);
      }
      if (!piece) break;

      const type: 'digits' | 'unit' | 'mult' | 'frac' =
        piece.kind === 'digits' ? 'digits' : piece.word.type === 'unit' ? 'unit' : piece.word.type;
      const value = piece.kind === 'digits' ? piece.value : piece.word.type === 'frac' ? piece.word.delta : piece.word.value;

      if (last) {
        const ok =
          (last.type === 'frac' && type !== 'frac') ||
          (last.type === 'digits' && type === 'mult') ||
          (last.type === 'unit' && (type === 'mult' ||
            (type === 'unit' && last.value >= 20 && last.value % 10 === 0 && last.value < 100 && value < 10 && Number.isInteger(value)))) ||
          (last.type === 'mult' && type !== 'mult');
        if (!ok) break;
      }

      if (type === 'frac') {
        pending = value;
      } else if (type === 'unit' || type === 'digits') {
        current += pending !== null ? value + pending : value;
        pending = null;
        hasNumber = true;
      } else {
        let base = current;
        if (base === 0) base = pending !== null ? 1 + pending : 1;
        pending = null;
        if (value === 100) current = base * 100;
        else {
          total += base * value;
          current = 0;
        }
        hasNumber = true;
      }
      last = { type, value };
      j++;
    }

    if (!hasNumber) {
      i = Math.max(j, i + 1);
      continue;
    }
    const spoken = round(total + current);
    let endTok = j - 1;

    // Unit or currency right after (allowing one linking word: "250 ka", "dhai sau ke rupaye").
    let unit = unitWord(tokens[j]);
    if (unit) endTok = j;
    else if (isFiller(tokens[j]) && unitWord(tokens[j + 1])?.kind === 'money') {
      unit = unitWord(tokens[j + 1]);
      endTok = j + 1;
    }
    let startTok = i;
    // Currency right before: "₹1200", "Rs. 1,200", "INR 500".
    const before = tokens[i - 1];
    const prevMention = mentions.at(-1);
    if (
      !unit &&
      before &&
      unitWord(before)?.kind === 'money' &&
      !(prevMention && before.start < prevMention.end) && // already part of the previous amount
      !CLAUSE_BREAK.test(text.slice(before.end, tokens[i].start).replace(/^\./, '')) // "Rs. 500" ok; "रुपये, दस" not
    ) {
      unit = unitWord(before);
      startTok = i - 1;
    }

    // Cues only count inside the same clause: "₹1200, teen piece hain" must not make 1200 stock.
    const sameClause = (a: number, b: number) => {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      return !CLAUSE_BREAK.test(text.slice(tokens[lo].end, tokens[hi].start));
    };
    const near = (from: number, to: number, set: Set<string>) => {
      const anchor = from > startTok ? endTok : startTok;
      for (let k = from; k <= to; k++) if (tokens[k] && set.has(tokens[k].key) && sameClause(anchor, k)) return true;
      return false;
    };
    const priceCue = near(startTok - 3, startTok - 1, PRICE_CUES);
    const stock = near(endTok + 1, endTok + 3, STOCK_CUES) || near(startTok - 2, startTok - 1, new Set(['stock', 'available', wordKey('स्टॉक')]));

    let kind: NumberMention['kind'];
    let value = spoken;
    let canonical: CanonicalUnit | null = null;
    if (unit) {
      kind = unit.kind;
      canonical = unit.unit;
      value = round(spoken * unit.factor);
    } else if (priceCue) {
      kind = 'money';
      canonical = 'inr';
    } else if (stock) {
      kind = 'count';
      canonical = 'piece';
    } else {
      kind = 'number';
    }

    const start = tokens[startTok].start;
    const end = tokens[endTok].end;
    mentions.push({ kind, value, unit: canonical, raw: text.slice(start, end), start, end, stock, priceCue });
    i = endTok + 1;
  }

  return { text: rewrite(text, mentions), mentions };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function rewrite(text: string, mentions: NumberMention[]): string {
  let out = '';
  let pos = 0;
  for (const m of mentions) {
    out += text.slice(pos, m.start) + formatMention(m);
    pos = m.end;
  }
  return out + text.slice(pos);
}

export function formatMention(m: Pick<NumberMention, 'kind' | 'value' | 'unit'>): string {
  switch (m.kind) {
    case 'money':
      return `₹${m.value}`;
    case 'weight':
      return `${m.value} g`;
    case 'volume':
      return `${m.value} ml`;
    case 'length':
      return m.unit === 'inch' ? `${m.value} inch` : `${m.value} m`;
    case 'count':
      return `${m.value} ${m.unit ?? 'piece'}`;
    default:
      return String(m.value);
  }
}
