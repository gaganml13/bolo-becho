import express, { type Express, type Request, type Response } from 'express';
import * as z from 'zod';
import { sanityCheck } from '../extract/sanity.ts';
import { ListingValidator } from '../extract/schema.ts';
import { sniffImageType } from '../vision/index.ts';
import { runCommand } from './commands.ts';
import { ondcCatalogItem } from './ondc.ts';
import { copyDemoInto, demoListings } from './seed.ts';
import type { ListingRecord, Seller, Store } from './store.ts';
import { parseName, parsePhone, parseVillage } from './voice.ts';

const bcp47 = z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/, 'language must be a BCP-47 tag like "hi-IN"');

const SellerCreate = z
  .object({
    name: z.string().trim().min(1).max(60),
    /** Digits or the words as spoken ("nau aath saat …") */
    phone: z.string().trim().min(1).max(200),
    language: bcp47,
    village: z.string().trim().max(60).nullish(),
  })
  .strict();

const ListingCreate = z
  .object({
    fields: ListingValidator,
    transcript: z.string().max(4000).default(''),
    confidence: z.number().min(0).max(1).nullish(),
  })
  .strict();

const CommandBody = z.object({ text: z.string().trim().min(1).max(500), language: bcp47, listing_id: z.string().max(40).optional() }).strict();
const ParseBody = z.object({ field: z.enum(['name', 'phone', 'village']), text: z.string().max(500) }).strict();

function bad(res: Response, err: z.ZodError) {
  res.status(400).json({ error: 'invalid_request', message: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
}

/** Absolute base for links in responses (ONDC images, share links). */
function baseUrl(req: Request, configured?: string) {
  if (configured) return configured.replace(/\/$/, '');
  const proto = req.get('x-forwarded-proto')?.split(',')[0] ?? req.protocol;
  return `${proto}://${req.get('x-forwarded-host') ?? req.get('host')}`;
}

const photoUrl = (l: ListingRecord) => (l.photo_path ? `/api/listings/${l.id}/photo` : null);

/** What anyone with the link sees. The phone is public on purpose: it is the WhatsApp order number. */
function publicView(l: ListingRecord, s: Seller) {
  return {
    id: l.id,
    status: l.status,
    fields: l.fields,
    photo_url: photoUrl(l),
    created_at: l.created_at,
    /** Sample listing: the app shows a "Demo" badge and no WhatsApp order button */
    demo: l.is_demo,
    seller: { name: s.name, village: s.village, phone: s.phone, language: s.language },
  };
}

/** The seller's own view also has the transcript and STT confidence. */
const ownerView = (l: ListingRecord, s: Seller) => ({ ...publicView(l, s), transcript: l.transcript, confidence: l.confidence });

export function registerShopRoutes(app: Express, store: Store, opts: { publicBaseUrl?: string } = {}) {
  const json = express.json({ limit: '64kb' });

  /** `Authorization: Bearer <token>` from POST /api/sellers. */
  const sellerOf = (req: Request): Seller | null => {
    const m = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(req.get('authorization') ?? '');
    return m ? store.sellerByToken(m[1]) : null;
  };
  const requireSeller = (req: Request, res: Response): Seller | null => {
    const s = sellerOf(req);
    if (!s) res.status(401).json({ error: 'unauthorized', message: 'Register first (POST /api/sellers) and send the token' });
    return s;
  };
  /** The seller's own listing, or 404 (also for someone else's, so ids can't be probed). */
  const ownListing = (req: Request, res: Response): [Seller, ListingRecord] | null => {
    const s = requireSeller(req, res);
    if (!s) return null;
    const l = store.getListing(req.params.id);
    if (!l || l.seller_id !== s.id) {
      res.status(404).json({ error: 'not_found', message: 'No such listing' });
      return null;
    }
    return [s, l];
  };
  const publishedListing = (req: Request, res: Response): [Seller, ListingRecord] | null => {
    const l = store.getListing(req.params.id);
    const s = l && store.getSeller(l.seller_id);
    if (!l || !s || l.status !== 'published') {
      res.status(404).json({ error: 'not_found', message: 'No such listing' });
      return null;
    }
    return [s, l];
  };

  // ---- sellers ----

  /** Turns an onboarding answer into a value: { field: "phone", text: "nau aath saat…" } → { value: "9876543210" }. */
  app.post('/api/onboarding/parse', json, (req, res) => {
    const p = ParseBody.safeParse(req.body);
    if (!p.success) return bad(res, p.error);
    const value = p.data.field === 'phone' ? parsePhone(p.data.text) : p.data.field === 'name' ? parseName(p.data.text) : parseVillage(p.data.text);
    res.json({ value });
  });

  app.post('/api/sellers', json, (req, res) => {
    const p = SellerCreate.safeParse(req.body);
    if (!p.success) return bad(res, p.error);
    const phone = parsePhone(p.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'invalid_phone', message: 'Phone must be a 10-digit Indian mobile number' });
      return;
    }
    const { seller, token } = store.createSeller({ name: p.data.name, phone, language: p.data.language, village: p.data.village || null });
    res.status(201).json({ seller, token });
  });

  app.get('/api/sellers/me', (req, res) => {
    const s = requireSeller(req, res);
    if (s) res.json({ seller: s });
  });

  // ---- listings ----

  app.post('/api/listings', json, (req, res) => {
    const s = requireSeller(req, res);
    if (!s) return;
    const p = ListingCreate.safeParse(req.body);
    if (!p.success) return bad(res, p.error);
    const l = store.createListing(s.id, { fields: p.data.fields, transcript: p.data.transcript, confidence: p.data.confidence ?? null });
    res.status(201).json(ownerView(l, s));
  });

  app.put('/api/listings/:id/photo', express.raw({ type: ['image/*', 'application/octet-stream'], limit: '1536kb' }), (req, res) => {
    const own = ownListing(req, res);
    if (!own) return;
    const body = req.body as unknown;
    const type = Buffer.isBuffer(body) ? sniffImageType(body) : null;
    if (!type) {
      res.status(400).json({ error: 'invalid_image', message: 'Send a JPEG, PNG or WebP image as the request body' });
      return;
    }
    store.savePhoto(own[1].id, body as Buffer, type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp');
    res.json(ownerView(store.getListing(own[1].id)!, own[0]));
  });

  /** Needs a photo and the required fields; returns the problems otherwise. */
  app.post('/api/listings/:id/publish', (req, res) => {
    const own = ownListing(req, res);
    if (!own) return;
    const [s, l] = own;
    const problems = sanityCheck(l.fields).filter((w) => w.severity === 'error');
    if (!l.photo_path) problems.unshift({ code: 'missing_required', severity: 'error', message: 'A photo is required' });
    if (problems.length) {
      res.status(422).json({ error: 'not_ready', message: problems.map((p) => p.message).join('; '), problems });
      return;
    }
    res.json(ownerView(store.updateListing(l.id, { status: 'published' }), s));
  });

  /** Public for published listings; the owner (with their token) can also read drafts. */
  app.get('/api/listings/:id', (req, res) => {
    const l = store.getListing(req.params.id);
    const owner = l ? sellerOf(req) : null;
    if (l && owner?.id === l.seller_id) return void res.json(ownerView(l, owner));
    const pub = publishedListing(req, res);
    if (pub) res.json(publicView(pub[1], pub[0]));
  });

  app.get('/api/listings/:id/photo', (req, res) => {
    const pub = publishedListing(req, res);
    if (!pub) return;
    const photo = pub[1].photo_path ? store.photo(pub[1].photo_path) : null;
    if (!photo) {
      res.status(404).json({ error: 'not_found', message: 'No photo' });
      return;
    }
    res.set('Cache-Control', 'public, max-age=300');
    if ('file' in photo) res.sendFile(photo.file, (err) => err && !res.headersSent && res.status(404).end());
    else res.type(pub[1].photo_path!.split('.').pop()!).send(photo.bytes);
  });

  app.get('/api/listings/:id/ondc', (req, res) => {
    const pub = publishedListing(req, res);
    if (pub) res.json(ondcCatalogItem(pub[1], pub[0], baseUrl(req, opts.publicBaseUrl)));
  });

  /** The seeded sample listings (public), shown before a seller has their own. */
  app.get('/api/demo', (_req, res) => {
    res.json({ listings: demoListings(store).map(([l, s]) => publicView(l, s)) });
  });

  // ---- my shop ----

  app.get('/api/shop', (req, res) => {
    const s = requireSeller(req, res);
    if (s) res.json({ seller: s, listings: store.listingsForSeller(s.id).map((l) => ownerView(l, s)) });
  });

  /** Copies the sample listings into the seller's (empty) shop, marked as demo. */
  app.post('/api/shop/demo', (req, res) => {
    const s = requireSeller(req, res);
    if (!s) return;
    if (store.listingsForSeller(s.id).some((l) => l.is_demo)) {
      res.status(409).json({ error: 'already_added', message: 'Demo items are already in this shop' });
      return;
    }
    copyDemoInto(store, s.id);
    res.status(201).json({ seller: s, listings: store.listingsForSeller(s.id).map((l) => ownerView(l, s)) });
  });

  /** Voice command → change applied (or a question back), with a reply to speak. */
  app.post('/api/shop/command', json, (req, res) => {
    const s = requireSeller(req, res);
    if (!s) return;
    const p = CommandBody.safeParse(req.body);
    if (!p.success) return bad(res, p.error);
    const r = runCommand(store, s.id, p.data);
    res.json({ ...r, listing: r.listing ? ownerView(r.listing, s) : undefined });
  });
}
