import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp, type AppConfig } from '../../src/app.ts';
import { sanityCheck } from '../../src/extract/sanity.ts';
import type { Listing } from '../../src/extract/schema.ts';

const base: Listing = {
  product_name: 'silk saree',
  category: 'saree',
  material: 'silk',
  colour: null,
  size: null,
  price_inr: 2000,
  quantity: 2,
  unit: 'piece',
  features: [],
  handmade: null,
  title_en: 'Silk Saree',
  title_local: 'silk saree',
  description_en: 'Silk saree.',
  description_local: 'silk saree.',
  field_confidence: { product_name: 0.9, category: 0.9, material: 0.9, colour: 0, size: 0, price_inr: 0.9, quantity: 0.9, unit: 0.9, handmade: 0 },
};

describe('sanity checks', () => {
  it('passes a normal listing', () => {
    expect(sanityCheck(base)).toEqual([]);
  });

  it.each([
    ['saree', 12, 'price_too_low'],
    ['saree', 50, 'price_too_low'],
    ['food', 5, 'price_too_low'],
    ['toy', 90_000, 'price_too_high'],
    ['pottery', 75, null],
    ['jewellery', 25, null],
  ] as const)('%s at ₹%d → %s', (category, price, code) => {
    const codes = sanityCheck({ ...base, category, price_inr: price }).map((w) => w.code);
    if (code) expect(codes).toContain(code);
    else expect(codes).toEqual([]);
  });

  it('suggests the likely intended price for a too-low one', () => {
    const [w] = sanityCheck({ ...base, price_inr: 12 });
    expect(w.message).toContain('₹1,200');
  });

  it('marks each missing required field as an error', () => {
    const w = sanityCheck({ ...base, product_name: '  ', price_inr: null, quantity: null, unit: null });
    expect(w.map((x) => [x.code, x.field, x.severity])).toEqual([
      ['missing_required', 'product_name', 'error'],
      ['missing_required', 'price_inr', 'error'],
      ['missing_required', 'quantity', 'error'],
    ]);
  });

  it('flags fractional or huge piece counts', () => {
    expect(sanityCheck({ ...base, quantity: 2.5 }).map((w) => w.code)).toEqual(['quantity_implausible']);
    expect(sanityCheck({ ...base, quantity: 50_000 }).map((w) => w.code)).toEqual(['quantity_implausible']);
    expect(sanityCheck({ ...base, quantity: 250, unit: 'g', category: 'food', price_inr: 150 })).toEqual([]);
  });
});

async function withServer(config: AppConfig, fn: (base: string) => Promise<void>) {
  const server = createApp(config).listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const post = (url: string, body: unknown) =>
  fetch(`${url}/api/extract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('POST /api/extract', () => {
  it('extracts with rules when no LLM key is configured', async () => {
    await withServer({}, async (url) => {
      const res = await post(url, { transcript: 'ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಬೆಲೆ ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ, ಎರಡು ಇವೆ', language: 'kn-IN' });
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, any>;
      expect(body.source).toBe('rules');
      expect(body.listing).toMatchObject({ category: 'saree', price_inr: 1500, quantity: 2, colour: 'red', material: 'silk' });
      expect(body.normalised.text).toContain('₹1500');
      expect(body.warnings).toEqual([]);
    });
  });

  it('defaults language to hi-IN', async () => {
    await withServer({}, async (url) => {
      const body = (await (await post(url, { transcript: 'laal saree, do hazaar rupaye, teen piece' })).json()) as Record<string, any>;
      expect(body.listing.description_local).toContain('कीमत');
    });
  });

  it.each([
    [{}, /transcript/],
    [{ transcript: '   ' }, /transcript is empty/],
    [{ transcript: 'x', language: 'Hindi' }, /BCP-47/],
    [{ transcript: 'x', extra: 1 }, /extra|Unrecognized/i],
    [{ transcript: 'x', photo: { colour: 'red', price: 5 } }, /photo|Unrecognized/i],
  ])('rejects %j with 400', async (body, msg) => {
    await withServer({}, async (url) => {
      const res = await post(url, body);
      expect(res.status).toBe(400);
      const json = (await res.json()) as { error: string; message: string };
      expect(json.error).toBe('invalid_request');
      expect(json.message).toMatch(msg);
    });
  });
});
