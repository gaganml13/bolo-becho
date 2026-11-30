import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { formatMention, type Normalised } from './normalise.ts';
import type { Confirmed } from './photo.ts';
import { ListingSchema, ListingValidator, type Listing, type PhotoAttributes } from './schema.ts';

export const EXTRACT_MODEL = 'claude-opus-5-5';

const LANGUAGE_NAMES: Record<string, string> = {
  hi: 'Hindi (Devanagari script)',
  bho: 'Bhojpuri (Devanagari script)',
  kn: 'Kannada (Kannada script)',
  en: 'English',
  ta: 'Tamil (Tamil script)',
  te: 'Telugu (Telugu script)',
  mr: 'Marathi (Devanagari script)',
  bn: 'Bengali (Bengali script)',
  gu: 'Gujarati (Gujarati script)',
};

const SYSTEM_PROMPT = `You turn a small Indian seller's spoken product description into a marketplace listing.
Sellers are artisans and self-help-group members speaking Hindi, Kannada, Bhojpuri or English, often code-mixed, transcribed by speech recognition (expect small transcription errors).

Rules:
- Use only what the seller said (plus photo attributes when speech is silent on them). Never invent a price, quantity, size or feature. Use null for anything not stated.
- Spoken numbers have already been parsed for you under "Detected numbers" — trust those values (e.g. "barah sau" = 1200, "dhai sau" = 250, "ek darjan" = 12, "paav kilo" = 250 g) rather than re-reading the words.
- price_inr is the price of one item or one pack, in rupees. quantity is how many items are in stock; for loose goods sold by weight or volume it is the pack size (then unit is g/kg/ml/litre).
- product_name keeps the seller's own words. title_en is a short, plain English title (colour, style, material, product). title_local and description_local are in the seller's language and its native script, even if the transcript was romanised.
- Descriptions are 1–2 short factual sentences. No marketing superlatives the seller did not use.
- field_confidence: 0.9+ when the seller said it explicitly, about 0.6 when inferred from context, 0.3 or less for a guess, 0 when the field is null.`;

export interface LlmExtractInput {
  transcript: string;
  language: string;
  normalised: Normalised;
  photo?: PhotoAttributes;
  confirmed?: Confirmed;
}

export class LlmOutputError extends Error {
  readonly attempts: string[];
  constructor(attempts: string[]) {
    super(`Model output failed validation twice: ${attempts.join(' | ')}`);
    this.attempts = attempts;
  }
}

export class LlmRefusalError extends Error {}

function userPrompt(input: LlmExtractInput): string {
  const lang = input.language.split('-')[0];
  const numbers = input.normalised.mentions.map((m) => ({
    said: m.raw,
    means: formatMention(m),
    kind: m.kind,
    ...(m.priceCue ? { near_price_word: true } : {}),
    ...(m.stock ? { near_stock_word: true } : {}),
  }));
  return [
    `Seller language: ${input.language} — write *_local fields in ${LANGUAGE_NAMES[lang] ?? input.language}.`,
    `Transcript: ${JSON.stringify(input.transcript)}`,
    `Normalised transcript: ${JSON.stringify(input.normalised.text)}`,
    `Detected numbers: ${JSON.stringify(numbers)}`,
    input.photo ? `Photo attributes (from an image classifier, may be wrong; the seller's words win): ${JSON.stringify(input.photo)}` : 'Photo attributes: none',
    ...(input.confirmed && Object.keys(input.confirmed).length
      ? [`Seller confirmed after a follow-up question (overrides both the transcript and the photo; use it in the name, titles and descriptions too): ${JSON.stringify(input.confirmed)}`]
      : []),
  ].join('\n');
}

/**
 * Extracts a listing with Claude using structured outputs (JSON constrained to ListingSchema),
 * validates it with zod, and retries once if the output is missing, unparseable or fails validation.
 * API errors (auth, rate limit, network) propagate as Anthropic.APIError for the caller to handle.
 */
export async function extractWithLlm(
  client: Anthropic,
  input: LlmExtractInput,
  opts: { model?: string; effort?: 'low' | 'medium' | 'high' } = {},
): Promise<{ listing: Listing; attempts: number; model: string }> {
  const failures: string[] = [];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: userPrompt(input) }];

  for (let attempt = 1; attempt <= 2; attempt++) {
    let response;
    try {
      response = await client.beta.messages.parse({
        model: opts.model ?? EXTRACT_MODEL,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        messages,
        // Short extraction task: low effort keeps latency down for the voice flow.
        output_config: { format: betaZodOutputFormat(ListingSchema), effort: opts.effort ?? 'low' },
        // Server-side refusal fallback: if a safety classifier declines, the API reruns on a fallback model.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
    } catch (err) {
      if (err instanceof Anthropic.APIError) throw err; // not a JSON problem — let the caller fall back
      failures.push(`attempt ${attempt}: unparseable output (${err instanceof Error ? err.message : String(err)})`);
      messages.splice(1);
      messages.push({ role: 'user', content: retryNote(failures.at(-1)!) });
      continue;
    }

    if (response.stop_reason === 'refusal') {
      throw new LlmRefusalError(`Model declined: ${response.stop_details?.category ?? 'unspecified'}`);
    }

    let problem: string;
    if (response.stop_reason === 'max_tokens') {
      problem = 'output was cut off (max_tokens)';
    } else if (!response.parsed_output) {
      problem = 'no JSON object in the reply';
    } else {
      const checked = ListingValidator.safeParse(response.parsed_output);
      if (checked.success) return { listing: checked.data, attempts: attempt, model: response.model };
      problem = checked.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    }
    failures.push(`attempt ${attempt}: ${problem}`);
    // Ask again with the problems spelled out (no assistant prefill on this model, so a fresh user turn).
    messages.splice(1);
    messages.push({ role: 'user', content: retryNote(problem) });
  }
  throw new LlmOutputError(failures);
}

const retryNote = (problem: string) =>
  `Your previous reply could not be used (${problem}). Reply again with a single JSON object that matches the schema exactly.`;
