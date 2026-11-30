import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { extractListing } from '../../src/extract/index.ts';
import { EXTRACT_MODEL } from '../../src/extract/llm.ts';
import type { Listing } from '../../src/extract/schema.ts';

// Claude path with a stand-in client: request shape, zod validation, one retry, fallbacks.

type Reply = Record<string, unknown> | Error;

function fakeClaude(replies: Reply[]) {
  const calls: Array<Record<string, unknown> & { messages: Array<{ role: string; content: string }> }> = [];
  const client = {
    beta: {
      messages: {
        parse: async (params: Record<string, unknown> & { messages: Array<{ role: string; content: string }> }) => {
          calls.push({ ...params, messages: [...params.messages] });
          const r = replies[calls.length - 1];
          if (!r) throw new Error('unexpected extra call');
          if (r instanceof Error) throw r;
          return r;
        },
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

const ok = (parsed_output: unknown) => ({ stop_reason: 'end_turn', stop_details: null, model: EXTRACT_MODEL, parsed_output, content: [] });

const dupatta: Listing = {
  product_name: 'laal banarasi silk dupatta',
  category: 'dupatta',
  material: 'silk',
  colour: 'red',
  size: null,
  price_inr: 1200,
  quantity: 3,
  unit: 'piece',
  features: ['zari work'],
  handmade: null,
  title_en: 'Red Banarasi Silk Dupatta',
  title_local: 'लाल बनारसी सिल्क दुपट्टा',
  description_en: 'Red Banarasi silk dupatta with zari work.',
  description_local: 'असली ज़री के काम वाला लाल बनारसी सिल्क दुपट्टा।',
  field_confidence: { product_name: 0.9, category: 0.95, material: 0.95, colour: 0.95, size: 0, price_inr: 0.95, quantity: 0.9, unit: 0.9, handmade: 0 },
};

const SAY = 'Yeh laal banarasi silk dupatta hai, asli zari ka kaam, keemat barah sau rupaye, teen piece hain';

describe('Claude extraction', () => {
  it('sends a structured-output request with normalised numbers, language and photo hints', async () => {
    const { client, calls } = fakeClaude([ok(dupatta)]);
    const r = await extractListing(
      { transcript: SAY, language: 'hi-IN', photo: { colour: 'red', labels: ['textile'] } },
      { llm: client },
    );

    expect(r.source).toBe('llm');
    expect(r.model).toBe(EXTRACT_MODEL);
    expect(r.listing).toEqual(dupatta);
    expect(r.warnings).toEqual([]);

    const req = calls[0] as Record<string, any>;
    expect(req.model).toBe('claude-opus-5-5');
    expect(req.output_config.effort).toBe('low');
    expect(req.output_config.format.type).toBe('json_schema');
    expect(req.output_config.format.schema.required).toEqual(expect.arrayContaining(['product_name', 'price_inr', 'quantity', 'field_confidence']));
    expect(req.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(req.fallbacks).toBe('default');
    const prompt = req.messages[0].content as string;
    expect(prompt).toContain('"means":"₹1200"');
    expect(prompt).toContain('"means":"3 piece"');
    expect(prompt).toContain('Hindi (Devanagari script)');
    expect(prompt).toContain('"labels":["textile"]');
  });

  it('asks for Kannada script for a Kannada seller', async () => {
    const { client, calls } = fakeClaude([ok({ ...dupatta, category: 'saree' })]);
    await extractListing({ transcript: 'ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಬೆಲೆ ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ', language: 'kn-IN' }, { llm: client });
    expect(calls[0].messages[0].content).toContain('Kannada (Kannada script)');
    expect(calls[0].messages[0].content).toContain('"means":"₹1500"');
  });

  it('retries once when the reply has no parseable JSON, then succeeds', async () => {
    const { client, calls } = fakeClaude([ok(null), ok(dupatta)]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(r.source).toBe('llm');
    expect(calls).toHaveLength(2);
    expect(calls[1].messages).toHaveLength(2);
    expect(calls[1].messages[1].content).toMatch(/no JSON object/);
  });

  it('retries once when the SDK cannot parse the JSON', async () => {
    const { client, calls } = fakeClaude([new SyntaxError('Unexpected token } in JSON'), ok(dupatta)]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(r.source).toBe('llm');
    expect(calls).toHaveLength(2);
  });

  it('retries with the zod errors spelled out when values are out of range', async () => {
    const bad = { ...dupatta, price_inr: -5, field_confidence: { ...dupatta.field_confidence, colour: 1.7 } };
    const { client, calls } = fakeClaude([ok(bad), ok(dupatta)]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(r.listing.price_inr).toBe(1200);
    const note = calls[1].messages[1].content;
    expect(note).toContain('price_inr');
    expect(note).toContain('field_confidence.colour');
  });

  it('retries when the output was cut off at max_tokens', async () => {
    const { client, calls } = fakeClaude([{ ...ok(null), stop_reason: 'max_tokens' }, ok(dupatta)]);
    await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(calls[1].messages[1].content).toMatch(/cut off/);
  });

  it('falls back to rules after two bad replies (only one retry)', async () => {
    const { client, calls } = fakeClaude([ok(null), ok({ ...dupatta, quantity: 3, unit: null })]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(calls).toHaveLength(2);
    expect(r.source).toBe('rules');
    expect(r.listing.price_inr).toBe(1200); // rules still got it
    expect(r.warnings.map((w) => w.code)).toContain('llm_invalid_output');
  });

  it('falls back to rules when the API is unavailable (no extra retry on top of the SDK’s)', async () => {
    const err = new Anthropic.RateLimitError(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }, 'slow down', new Headers());
    const { client, calls } = fakeClaude([err]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(calls).toHaveLength(1);
    expect(r.source).toBe('rules');
    expect(r.warnings.map((w) => w.code)).toContain('llm_unavailable');
  });

  it('falls back to rules on a refusal', async () => {
    const { client } = fakeClaude([{ ...ok(null), stop_reason: 'refusal', stop_details: { type: 'refusal', category: null } }]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    expect(r.source).toBe('rules');
  });

  it('flags a price that disagrees with the spoken amount', async () => {
    const { client } = fakeClaude([ok({ ...dupatta, price_inr: 2200 })]);
    const r = await extractListing({ transcript: SAY, language: 'hi-IN' }, { llm: client });
    const conflict = r.warnings.find((w) => w.code === 'price_conflict');
    expect(conflict?.message).toContain('₹1,200');
  });

  it('runs sanity checks on LLM output too (saree at ₹12)', async () => {
    const { client } = fakeClaude([ok({ ...dupatta, category: 'saree', price_inr: 12 })]);
    const r = await extractListing({ transcript: 'saree ka daam 12 rupaye, teen piece', language: 'hi-IN' }, { llm: client });
    expect(r.warnings.map((w) => w.code)).toContain('price_too_low');
  });
});
