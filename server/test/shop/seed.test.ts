import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { sanityCheck } from '../../src/extract/sanity.ts';
import { ListingValidator } from '../../src/extract/schema.ts';
import { DEMO_LISTING_COUNT, demoSeedData, seedDemo } from '../../src/shop/seed.ts';
import { Store } from '../../src/shop/store.ts';

const SEED_DIR = fileURLToPath(new URL('../../seed', import.meta.url));

describe('demo seed data', () => {
  it('has 6 listings: Channapatna toys, Ilkal sarees, pickle, papad', () => {
    const all = demoSeedData().flatMap((s) => s.listings.map((l) => l.fields));
    expect(DEMO_LISTING_COUNT).toBe(6);
    expect(all.map((f) => f.title_en)).toEqual([
      'Channapatna Wooden Toy Set',
      'Channapatna Wooden Spinning Top',
      'Green Ilkal Silk-Cotton Saree with Red Border',
      'Blue Ilkal Cotton Saree',
      'Homemade Mango Pickle (500 g)',
      'Bikaneri Moong Dal Papad (250 g)',
    ]);
  });

  it.each(demoSeedData().flatMap((s) => s.listings.map((l) => [l.fields.title_en, l.fields] as const)))(
    '%s is a valid, publishable listing',
    (_t, fields) => {
      expect(ListingValidator.safeParse(fields).success).toBe(true);
      expect(sanityCheck(fields)).toEqual([]);
    },
  );
});

describe('seedDemo', () => {
  it('adds 3 demo sellers and 6 published listings with photos, once', () => {
    const store = new Store(null);
    expect(seedDemo(store, SEED_DIR)).toEqual({ created: 6 });
    expect(seedDemo(store, SEED_DIR)).toEqual({ created: 0 });
    const sellers = store.demoSellers();
    expect(sellers.map((s) => s.village)).toEqual(['Channapatna, Ramanagara', 'Ilkal, Bagalkot', 'Bikaner, Rajasthan']);
    expect(sellers.every((s) => s.phone === '' && s.is_demo)).toBe(true);
    const listings = sellers.flatMap((s) => store.listingsForSeller(s.id));
    expect(listings).toHaveLength(6);
    expect(listings.every((l) => l.status === 'published' && l.is_demo && l.photo_path)).toBe(true);
    store.close();
  });

  it('upgrades a database created before the demo columns existed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bb-migrate-'));
    try {
      const old = new DatabaseSync(join(dir, 'bolobecho.db'));
      old.exec(`CREATE TABLE sellers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, language TEXT NOT NULL, village TEXT,
                  token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT 'x');
                CREATE TABLE listings (id TEXT PRIMARY KEY, seller_id TEXT NOT NULL, photo_path TEXT, fields TEXT NOT NULL, transcript TEXT NOT NULL DEFAULT '',
                  confidence REAL, status TEXT NOT NULL DEFAULT 'draft', created_at TEXT NOT NULL DEFAULT 'x');
                INSERT INTO sellers (id, name, phone, language, token_hash) VALUES ('s1', 'Old', '9876543210', 'hi-IN', 'h');`);
      old.close();
      const store = new Store(dir);
      expect(store.getSeller('s1')).toMatchObject({ name: 'Old', is_demo: false });
      expect(seedDemo(store, SEED_DIR).created).toBe(6);
      store.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('demo endpoints', () => {
  async function withApp(fn: (base: string, store: Store) => Promise<void>) {
    const store = new Store(null);
    seedDemo(store, SEED_DIR);
    const server = createApp({ store }).listen(0);
    await new Promise((r) => server.once('listening', r));
    try {
      await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, store);
    } finally {
      await new Promise((r) => server.close(r));
      store.close();
    }
  }
  const post = (url: string, body?: unknown, token?: string) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('GET /api/demo lists the sample listings, marked demo, without a phone', async () => {
    await withApp(async (base) => {
      const { listings } = (await (await fetch(`${base}/api/demo`)).json()) as { listings: Array<Record<string, any>> };
      expect(listings).toHaveLength(6);
      expect(listings.every((l) => l.demo === true && l.seller.phone === '' && l.photo_url)).toBe(true);
      const photo = await fetch(`${base}${listings[0].photo_url}`);
      expect(photo.headers.get('content-type')).toContain('image/jpeg');
      expect((await fetch(`${base}/api/listings/${listings[0].id}/ondc`)).status).toBe(200);
    });
  });

  it('POST /api/shop/demo copies them into a new seller’s shop once; voice commands then work', async () => {
    await withApp(async (base) => {
      const reg = (await (await post(`${base}/api/sellers`, { name: 'Asha', phone: '9876543210', language: 'hi-IN' })).json()) as { token: string };
      const added = await post(`${base}/api/shop/demo`, undefined, reg.token);
      expect(added.status).toBe(201);
      const shop = (await added.json()) as { listings: Array<Record<string, any>> };
      expect(shop.listings).toHaveLength(6);
      expect(shop.listings.every((l) => l.demo && l.status === 'published' && l.photo_url)).toBe(true);
      expect((await post(`${base}/api/shop/demo`, undefined, reg.token)).status).toBe(409);

      const cmd = async (text: string) => (await (await post(`${base}/api/shop/command`, { text, language: 'hi-IN' }, reg.token)).json()) as Record<string, any>;
      expect(await cmd('papad ka daam sau rupaye karo')).toMatchObject({ status: 'applied' });
      expect((await cmd('saree do bik gayi')).status).toBe('needs_choice'); // two Ilkal sarees
      expect((await cmd('neeli saree do bik gayi')).listing.fields.quantity).toBe(4);
    });
  });
});
