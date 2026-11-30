import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { extractListing } from '../../src/extract/index.ts';
import type { Listing } from '../../src/extract/schema.ts';
import { Store } from '../../src/shop/store.ts';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 9)]);

let store: Store;
let base: string;
let close: () => Promise<void>;

beforeEach(async () => {
  store = new Store(null);
  const server = createApp({ store, publicBaseUrl: 'https://bolobecho.example' }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((r) => server.close(() => r()));
});
afterEach(async () => {
  await close();
  store.close();
});

type Json = Record<string, any>;
const call = async (method: string, path: string, opts: { token?: string; json?: unknown; body?: Buffer; type?: string } = {}) => {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.body) {
    headers['content-type'] = opts.type ?? 'image/jpeg';
    body = new Uint8Array(opts.body);
  }
  const res = await fetch(base + path, { method, headers, body });
  const text = await res.text();
  let data: Json = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, headers: res.headers };
};

const register = async (name = 'Sunita Devi', phone = 'nau aath saat chhe paanch chaar teen do ek shunya', language = 'hi-IN') =>
  (await call('POST', '/api/sellers', { json: { name, phone, language, village: 'Chiraigaon' } })).data as { seller: Json; token: string };

async function listingFrom(transcript: string, language = 'hi-IN'): Promise<Listing> {
  return (await extractListing({ transcript, language })).listing;
}

async function publish(token: string, transcript: string, language = 'hi-IN') {
  const created = await call('POST', '/api/listings', { token, json: { fields: await listingFrom(transcript, language), transcript, confidence: 0.93 } });
  await call('PUT', `/api/listings/${created.data.id}/photo`, { token, body: JPEG });
  const pub = await call('POST', `/api/listings/${created.data.id}/publish`, { token });
  expect(pub.status).toBe(200);
  return pub.data;
}

describe('sellers', () => {
  it('registers with a spoken phone number and returns a token', async () => {
    const res = await call('POST', '/api/sellers', {
      json: { name: 'Sunita Devi', phone: 'nau aath saat chhe paanch chaar teen do ek shunya', language: 'hi-IN', village: 'Chiraigaon' },
    });
    expect(res.status).toBe(201);
    expect(res.data.seller).toMatchObject({ name: 'Sunita Devi', phone: '9876543210', language: 'hi-IN', village: 'Chiraigaon' });
    expect(res.data.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);

    const me = await call('GET', '/api/sellers/me', { token: res.data.token });
    expect(me.data.seller.id).toBe(res.data.seller.id);
  });

  it('rejects a phone that is not a 10-digit mobile', async () => {
    const res = await call('POST', '/api/sellers', { json: { name: 'A', phone: '12345', language: 'hi-IN' } });
    expect(res.status).toBe(400);
    expect(res.data.error).toBe('invalid_phone');
  });

  it('parses onboarding answers', async () => {
    const parse = async (field: string, text: string) => (await call('POST', '/api/onboarding/parse', { json: { field, text } })).data.value;
    expect(await parse('name', 'Mera naam Sunita Devi hai')).toBe('Sunita Devi');
    expect(await parse('phone', '98765 43210')).toBe('9876543210');
    expect(await parse('village', 'ನಮ್ಮ ಊರು ಮಂಡ್ಯ')).toBe('ಮಂಡ್ಯ');
  });

  it('needs the token for anything that writes', async () => {
    expect((await call('POST', '/api/listings', { json: {} })).status).toBe(401);
    expect((await call('GET', '/api/shop', { token: 'x'.repeat(43) })).status).toBe(401);
    expect((await call('POST', '/api/shop/command', { json: { text: 'do bik gaye', language: 'hi-IN' } })).status).toBe(401);
  });
});

describe('listing → publish → public page data', () => {
  it('runs the whole flow', async () => {
    const { token } = await register();
    const said = 'यह लाल बनारसी सिल्क दुपट्टा है, कीमत बारह सौ रुपये, तीन पीस हैं';
    const created = await call('POST', '/api/listings', { token, json: { fields: await listingFrom(said), transcript: said, confidence: 0.93 } });
    expect(created.status).toBe(201);
    const id = created.data.id as string;
    expect(id).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(created.data.status).toBe('draft');

    // Drafts are private.
    expect((await call('GET', `/api/listings/${id}`)).status).toBe(404);
    expect((await call('GET', `/api/listings/${id}`, { token })).data.transcript).toBe(said);

    // No photo yet → not ready.
    const early = await call('POST', `/api/listings/${id}/publish`, { token });
    expect(early.status).toBe(422);
    expect(early.data.problems[0].message).toMatch(/photo/);

    expect((await call('PUT', `/api/listings/${id}/photo`, { token, body: Buffer.from('nope') })).status).toBe(400);
    expect((await call('PUT', `/api/listings/${id}/photo`, { token, body: JPEG })).data.photo_url).toBe(`/api/listings/${id}/photo`);

    const pub = await call('POST', `/api/listings/${id}/publish`, { token });
    expect(pub.status).toBe(200);
    expect(pub.data.status).toBe('published');

    // Public view: bilingual fields, seller village and WhatsApp number, but not the transcript.
    const view = await call('GET', `/api/listings/${id}`);
    expect(view.status).toBe(200);
    expect(view.data.fields).toMatchObject({ title_local: 'लाल बनारसी सिल्क दुपट्टा', title_en: 'Red Banarasi Silk Dupatta', price_inr: 1200, quantity: 3 });
    expect(view.data.seller).toEqual({ name: 'Sunita Devi', village: 'Chiraigaon', phone: '9876543210', language: 'hi-IN' });
    expect(view.data.transcript).toBeUndefined();
    expect(view.data.confidence).toBeUndefined();

    const photo = await fetch(`${base}/api/listings/${id}/photo`);
    expect(photo.status).toBe(200);
    expect(Buffer.from(await photo.arrayBuffer()).equals(JPEG)).toBe(true);
  });

  it('refuses to publish without the required fields', async () => {
    const { token } = await register();
    const fields = await listingFrom('laal dupatta, bahut sundar');
    const created = await call('POST', '/api/listings', { token, json: { fields } });
    await call('PUT', `/api/listings/${created.data.id}/photo`, { token, body: JPEG });
    const res = await call('POST', `/api/listings/${created.data.id}/publish`, { token });
    expect(res.status).toBe(422);
    expect(res.data.problems.map((p: Json) => p.field)).toEqual(['price_inr', 'quantity']);
  });

  it('rejects listing fields that fail validation', async () => {
    const { token } = await register();
    const fields = { ...(await listingFrom('laal saree 2000 rupaye 2 piece')), price_inr: -5 };
    expect((await call('POST', '/api/listings', { token, json: { fields } })).status).toBe(400);
  });

  it("does not let one seller touch another's listing", async () => {
    const a = await register('A');
    const b = await register('B');
    const l = await publish(a.token, 'laal saree, do hazaar rupaye, teen piece hain');
    expect((await call('PUT', `/api/listings/${l.id}/photo`, { token: b.token, body: JPEG })).status).toBe(404);
    expect((await call('POST', `/api/listings/${l.id}/publish`, { token: b.token })).status).toBe(404);
    const cmd = await call('POST', '/api/shop/command', { token: b.token, json: { text: 'saree ka daam 1400 karo', language: 'hi-IN', listing_id: l.id } });
    expect(cmd.data.status).toBe('invalid'); // B's shop is empty
    expect((await call('GET', `/api/listings/${l.id}`)).data.fields.price_inr).toBe(2000);
  });

  it('returns an ONDC-style catalog item', async () => {
    const { token, seller } = await register();
    const l = await publish(token, 'यह लाल बनारसी सिल्क दुपट्टा है, कीमत बारह सौ रुपये, तीन पीस हैं');
    const res = await call('GET', `/api/listings/${l.id}/ondc`);
    expect(res.status).toBe(200);
    expect(res.data.context).toEqual({ domain: 'ONDC:RET12', country: 'IND', core_version: '1.2.0' });
    const provider = res.data.message.catalog['bpp/providers'][0];
    expect(provider).toMatchObject({ id: seller.id, descriptor: { name: 'Sunita Devi', short_desc: 'Chiraigaon' } });
    const item = provider.items[0];
    expect(item).toMatchObject({
      id: l.id,
      descriptor: {
        name: 'Red Banarasi Silk Dupatta',
        short_desc: 'लाल बनारसी सिल्क दुपट्टा',
        images: [`https://bolobecho.example/api/listings/${l.id}/photo`],
      },
      price: { currency: 'INR', value: '1200.00' },
      quantity: { available: { count: '3' } },
      category_id: 'Dupatta',
      '@ondc/org/contact_details_consumer_care': 'Sunita Devi,,9876543210',
    });
    expect(item.tags).toContainEqual({ code: 'origin', list: [{ code: 'country', value: 'IND' }] });
    expect(item.tags.find((t: Json) => t.code === 'attribute').list).toContainEqual({ code: 'colour', value: 'red' });
    expect(res.data.links.page).toBe(`https://bolobecho.example/p/${l.id}`);
  });

  it('uses pack size and grocery domain for food sold by weight', async () => {
    const { token } = await register();
    const l = await publish(token, 'Desi ghee ke besan laddoo, paav kilo ka dibba dedh sau rupaye');
    const res = await call('GET', `/api/listings/${l.id}/ondc`);
    expect(res.data.context.domain).toBe('ONDC:RET10');
    const item = res.data.message.catalog['bpp/providers'][0].items[0];
    expect(item.quantity).toEqual({ unitized: { measure: { unit: 'gram', value: '250' } }, available: { count: '99' }, maximum: { count: '99' } });
  });

  it('404s for unknown or draft listings and unknown endpoints', async () => {
    expect((await call('GET', '/api/listings/nope/ondc')).status).toBe(404);
    expect((await call('GET', '/api/listings/nope/photo')).status).toBe(404);
    expect((await call('GET', '/api/nothing-here')).data.error).toBe('not_found');
  });
});

describe('my shop voice commands', () => {
  const cmd = (token: string, text: string, extra: Json = {}) =>
    call('POST', '/api/shop/command', { token, json: { text, language: 'hi-IN', ...extra } }).then((r) => r.data);

  it('"mera dukaan dikhao" lists the shop', async () => {
    const { token } = await register();
    expect((await cmd(token, 'mera dukaan dikhao')).reply).toBe('आपकी दुकान में अभी कोई सामान नहीं है।');
    await publish(token, 'laal saree, do hazaar rupaye, teen piece hain');
    const r = await cmd(token, 'mera dukaan dikhao');
    expect(r).toMatchObject({ intent: 'show_shop', status: 'applied', reply: 'आपकी दुकान में 1 सामान हैं।' });
    const shop = await call('GET', '/api/shop', { token });
    expect(shop.data.listings).toHaveLength(1);
  });

  it('"saree ka daam 1400 karo" changes the price and the description', async () => {
    const { token } = await register();
    const l = await publish(token, 'laal saree, do hazaar rupaye, teen piece hain');
    await publish(token, 'mitti ke diye, barah ka set, dedh sau rupaye, das set hain');
    expect(l.fields.description_local).toContain('₹2,000');

    const r = await cmd(token, 'saree ka daam 1400 karo');
    expect(r).toMatchObject({ intent: 'set_price', status: 'applied' });
    expect(r.reply).toBe(`${l.fields.title_local} का दाम ₹1,400 कर दिया।`);
    expect(r.listing.fields.price_inr).toBe(1400);
    expect(r.listing.fields.description_local).toContain('₹1,400');
    expect(r.listing.fields.description_local).not.toContain('₹2,000');
    expect((await call('GET', `/api/listings/${l.id}`)).data.fields.price_inr).toBe(1400);
  });

  it('"do bik gaye" takes 2 off the stock', async () => {
    const { token } = await register();
    const l = await publish(token, 'laal saree, do hazaar rupaye, teen piece hain');
    const r = await cmd(token, 'do bik gaye');
    expect(r).toMatchObject({ intent: 'sold', status: 'applied', reply: `2 बिक गए। ${l.fields.title_local}: अब 1 बचे हैं।` });
    expect(r.listing.fields.quantity).toBe(1);

    const tooMany = await cmd(token, 'do bik gaye');
    expect(tooMany).toMatchObject({ status: 'invalid', code: 'not_enough' });
    expect((await cmd(token, 'ek bik gaya')).reply).toContain('स्टॉक ख़त्म');

    const ondc = await call('GET', `/api/listings/${l.id}/ondc`);
    expect(ondc.data.message.catalog['bpp/providers'][0].items[0].time.label).toBe('disable');
  });

  it('asks which item when it is ambiguous, then uses the one picked', async () => {
    const { token } = await register();
    const red = await publish(token, 'laal saree, do hazaar rupaye, teen piece hain');
    const blue = await publish(token, 'neeli saree, dhai hazaar rupaye, do piece hain');

    const ask = await cmd(token, 'do bik gaye');
    expect(ask).toMatchObject({ status: 'needs_choice', reply: 'कौन सा सामान? नीचे से चुनिए।' });
    expect(ask.candidates.map((c: Json) => c.id).sort()).toEqual([red.id, blue.id].sort());

    expect((await cmd(token, 'do bik gaye', { listing_id: blue.id })).listing.id).toBe(blue.id);
    expect((await cmd(token, 'laal saree ka daam 1800 karo')).listing.id).toBe(red.id); // colour decides
  });

  it('refuses an implausible price, a pack-size "stock", and an item that is not in the shop', async () => {
    const { token } = await register();
    await publish(token, 'laal saree, do hazaar rupaye, teen piece hain');
    expect(await cmd(token, 'saree ka daam 12 karo')).toMatchObject({ status: 'invalid', code: 'price_implausible' });
    expect(await cmd(token, 'kurta ka daam 500 karo')).toMatchObject({ status: 'invalid', code: 'not_found' });
    expect(await cmd(token, 'saree ka daam karo')).toMatchObject({ status: 'invalid', code: 'no_price' });

    const { token: t2 } = await register('Asha');
    await publish(t2, 'Desi ghee ke besan laddoo, paav kilo ka dibba dedh sau rupaye');
    expect(await cmd(t2, 'do bik gaye')).toMatchObject({ status: 'invalid', code: 'not_counted' });
  });

  it('replies in Kannada for a Kannada seller', async () => {
    const { token } = await register('Lakshmi', '9876543210', 'kn-IN');
    await publish(token, 'ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಬೆಲೆ ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ, ಎರಡು ಇವೆ', 'kn-IN');
    const r = await call('POST', '/api/shop/command', { token, json: { text: 'ಒಂದು ಮಾರಾಟವಾಯಿತು', language: 'kn-IN' } });
    expect(r.data.reply).toBe('1 ಮಾರಾಟವಾಯಿತು. ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ: ಇನ್ನು 1 ಉಳಿದಿವೆ.');
  });
});

describe('Store on disk', () => {
  it('keeps sellers, listings and photos across restarts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bb-store-'));
    try {
      const s1 = new Store(dir);
      const { seller, token } = s1.createSeller({ name: 'A', phone: '9876543210', language: 'hi-IN', village: null });
      const l = s1.createListing(seller.id, { fields: await listingFrom('laal saree 2000 rupaye 2 piece'), transcript: 't', confidence: null });
      const rel = s1.savePhoto(l.id, JPEG, 'jpg');
      s1.close();

      const s2 = new Store(dir);
      expect(s2.sellerByToken(token)?.id).toBe(seller.id);
      expect(s2.getListing(l.id)?.fields.category).toBe('saree');
      expect(rel).toBe(`uploads/${l.id}.jpg`);
      expect(readFileSync(join(dir, rel)).equals(JPEG)).toBe(true);
      expect(existsSync(join(dir, 'bolobecho.db'))).toBe(true);
      s2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
