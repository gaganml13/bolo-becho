import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Listing } from '../extract/schema.ts';

// SQLite (Node's built-in node:sqlite) for sellers and listings; photos as files in <dataDir>/uploads.

export type ListingStatus = 'draft' | 'published' | 'archived';

export interface Seller {
  id: string;
  name: string;
  phone: string;
  language: string;
  village: string | null;
  /** Seeded demo seller (no real phone; ordering disabled) */
  is_demo?: boolean;
}

export interface ListingRecord {
  id: string;
  seller_id: string;
  /** Relative to the data dir, e.g. "uploads/k3x9….jpg" */
  photo_path: string | null;
  fields: Listing;
  transcript: string;
  /** Speech-to-text confidence of the description recording (0..1), when the engine gave one */
  confidence: number | null;
  status: ListingStatus;
  created_at: string;
  /** Seeded sample listing, or a copy of one in a seller's shop */
  is_demo: boolean;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sellers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  language   TEXT NOT NULL,
  village    TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS listings (
  id          TEXT PRIMARY KEY,
  seller_id   TEXT NOT NULL REFERENCES sellers(id),
  photo_path  TEXT,
  fields      TEXT NOT NULL CHECK (json_valid(fields)),
  transcript  TEXT NOT NULL DEFAULT '',
  confidence  REAL,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS listings_by_seller ON listings (seller_id, created_at DESC);
`;

/** Columns added after the first schema; added in place to existing databases. */
const MIGRATIONS: Array<[table: string, column: string, ddl: string]> = [
  ['sellers', 'is_demo', 'ALTER TABLE sellers ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0'],
  ['listings', 'is_demo', 'ALTER TABLE listings ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0'],
];

/** URL-safe random id; 10 chars ≈ 60 bits, so listing links can't be enumerated. */
const newId = (bytes = 8) => randomBytes(bytes).toString('base64url').replace(/[-_]/g, '').slice(0, 10).padEnd(10, '0');
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

type Row = Record<string, unknown>;

function toListing(r: Row): ListingRecord {
  return {
    id: String(r.id),
    seller_id: String(r.seller_id),
    photo_path: (r.photo_path as string | null) ?? null,
    fields: JSON.parse(String(r.fields)) as Listing,
    transcript: String(r.transcript ?? ''),
    confidence: r.confidence === null || r.confidence === undefined ? null : Number(r.confidence),
    status: r.status as ListingStatus,
    created_at: String(r.created_at),
    is_demo: Number(r.is_demo ?? 0) === 1,
  };
}

function toSeller(r: Row): Seller {
  return {
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone),
    language: String(r.language),
    village: (r.village as string | null) ?? null,
    is_demo: Number(r.is_demo ?? 0) === 1,
  };
}

export class Store {
  readonly db: DatabaseSync;
  readonly dataDir: string | null;

  /** `dataDir` null → in-memory database and in-memory photos (tests). */
  constructor(dataDir: string | null) {
    this.dataDir = dataDir;
    if (dataDir) mkdirSync(join(dataDir, 'uploads'), { recursive: true });
    this.db = new DatabaseSync(dataDir ? join(dataDir, 'bolobecho.db') : ':memory:');
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
    this.db.exec(SCHEMA);
    for (const [table, column, ddl] of MIGRATIONS) {
      const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Row[];
      if (!cols.some((c) => c.name === column)) this.db.exec(ddl);
    }
  }

  private memPhotos = new Map<string, Buffer>();

  close() {
    this.db.close();
  }

  // ---- sellers ----

  /** Every registration is a new seller with its own device token (no passwords in the prototype). */
  createSeller(s: Omit<Seller, 'id'>): { seller: Seller; token: string } {
    const id = newId();
    const token = randomBytes(32).toString('base64url');
    this.db
      .prepare('INSERT INTO sellers (id, name, phone, language, village, token_hash, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, s.name, s.phone, s.language, s.village, hashToken(token), s.is_demo ? 1 : 0);
    return { seller: { id, ...s, is_demo: Boolean(s.is_demo) }, token };
  }

  demoSellers(): Seller[] {
    return (this.db.prepare('SELECT * FROM sellers WHERE is_demo = 1 ORDER BY created_at').all() as Row[]).map(toSeller);
  }

  sellerByToken(token: string): Seller | null {
    const h = hashToken(token);
    const row = this.db.prepare('SELECT * FROM sellers WHERE token_hash = ?').get(h) as Row | undefined;
    if (!row) return null;
    // Constant-time compare of the stored hash (the lookup itself is by hash, so this is belt and braces).
    const a = Buffer.from(String(row.token_hash));
    const b = Buffer.from(h);
    return a.length === b.length && timingSafeEqual(a, b) ? toSeller(row) : null;
  }

  getSeller(id: string): Seller | null {
    const row = this.db.prepare('SELECT * FROM sellers WHERE id = ?').get(id) as Row | undefined;
    return row ? toSeller(row) : null;
  }

  // ---- listings ----

  createListing(sellerId: string, l: { fields: Listing; transcript: string; confidence: number | null; is_demo?: boolean }): ListingRecord {
    const id = newId();
    this.db
      .prepare('INSERT INTO listings (id, seller_id, fields, transcript, confidence, is_demo) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, sellerId, JSON.stringify(l.fields), l.transcript, l.confidence, l.is_demo ? 1 : 0);
    return this.getListing(id)!;
  }

  getListing(id: string): ListingRecord | null {
    const row = this.db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as Row | undefined;
    return row ? toListing(row) : null;
  }

  listingsForSeller(sellerId: string): ListingRecord[] {
    return (this.db.prepare("SELECT * FROM listings WHERE seller_id = ? AND status != 'archived' ORDER BY created_at DESC").all(sellerId) as Row[]).map(toListing);
  }

  updateListing(id: string, patch: { fields?: Listing; status?: ListingStatus; photo_path?: string }): ListingRecord {
    if (patch.fields) this.db.prepare('UPDATE listings SET fields = ? WHERE id = ?').run(JSON.stringify(patch.fields), id);
    if (patch.status) this.db.prepare('UPDATE listings SET status = ? WHERE id = ?').run(patch.status, id);
    if (patch.photo_path) this.db.prepare('UPDATE listings SET photo_path = ? WHERE id = ?').run(patch.photo_path, id);
    return this.getListing(id)!;
  }

  /** Copies a photo already in the store to another listing (demo listings copied into a shop). */
  copyPhoto(fromRel: string, toListingId: string): string | null {
    const src = this.photo(fromRel);
    if (!src) return null;
    const bytes = 'bytes' in src ? src.bytes : readFileSync(src.file);
    const ext = fromRel.split('.').pop() as 'jpg' | 'png' | 'webp';
    return this.savePhoto(toListingId, bytes, ext);
  }

  // ---- photos ----

  /** Writes atomically (temp file + rename) so a half-written photo is never served. */
  savePhoto(listingId: string, bytes: Buffer, ext: 'jpg' | 'png' | 'webp'): string {
    const rel = `uploads/${listingId}.${ext}`;
    if (!this.dataDir) {
      this.memPhotos.set(rel, bytes);
    } else {
      const abs = join(this.dataDir, rel);
      const tmp = `${abs}.${randomBytes(4).toString('hex')}.tmp`;
      writeFileSync(tmp, bytes);
      renameSync(tmp, abs);
      const old = this.getListing(listingId)?.photo_path;
      if (old && old !== rel) rmSync(join(this.dataDir, old), { force: true });
    }
    this.updateListing(listingId, { photo_path: rel });
    return rel;
  }

  /** Absolute file path (on disk) or the bytes (in-memory store). */
  photo(rel: string): { file: string } | { bytes: Buffer } | null {
    if (!/^uploads\/[A-Za-z0-9]+\.(jpg|png|webp)$/.test(rel)) return null;
    if (!this.dataDir) {
      const b = this.memPhotos.get(rel);
      return b ? { bytes: b } : null;
    }
    return { file: join(this.dataDir, rel) };
  }
}
