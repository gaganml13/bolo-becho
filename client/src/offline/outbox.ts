import type { Listing } from '../photo/extract';

// IndexedDB outbox for work done without a network. Blobs (photo, audio) are stored as-is.
//
//  capture — photo + the seller's recorded description, taken offline. On reconnect it is
//            transcribed, analysed and saved as a *draft* (the seller reviews it before publishing).
//  publish — a listing the seller already reviewed and tapped "publish" on while offline.
//            On reconnect it is saved, its photo uploaded, and published.

export type OutboxState =
  | 'pending' // waiting for the network
  | 'sending'
  | 'needs_speech' // photo kept, but the description couldn't be transcribed: the seller speaks again
  | 'failed'; // the server refused it; shown with retry / delete

interface Base {
  id: string;
  createdAt: number;
  state: OutboxState;
  attempts: number;
  /** Earliest time for the next automatic try (backoff) */
  nextAttemptAt: number;
  lastError?: string;
  /** Set once the server has the listing, so a retry doesn't create it twice */
  savedId?: string;
}

export interface CaptureItem extends Base {
  kind: 'capture';
  /** BCP-47 of the seller's language, e.g. "hi-IN" */
  language: string;
  photo?: Blob;
  /** 16 kHz mono WAV */
  audio: Blob;
}

export interface PublishItem extends Base {
  kind: 'publish';
  fields: Listing;
  transcript: string;
  confidence: number | null;
  photo: Blob;
}

export type OutboxItem = CaptureItem | PublishItem;
export type NewOutboxItem = Omit<CaptureItem, keyof Base> | Omit<PublishItem, keyof Base>;

const DB_NAME = 'bolo-becho';
const STORE = 'outbox';
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted'));
      }),
  );
}

// ---- change notifications (this tab + other tabs) ----

const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('bb-outbox') : null;
channel?.addEventListener('message', () => listeners.forEach((l) => l()));
function changed() {
  listeners.forEach((l) => l());
  channel?.postMessage('changed');
}
export function subscribeOutbox(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---- CRUD ----

export async function listOutbox(): Promise<OutboxItem[]> {
  const all = await tx('readonly', (s) => s.getAll() as IDBRequest<OutboxItem[]>);
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function addToOutbox(item: NewOutboxItem, extra: { savedId?: string } = {}): Promise<OutboxItem> {
  const full = {
    ...item,
    ...extra,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    state: 'pending',
    attempts: 0,
    nextAttemptAt: 0,
  } as OutboxItem;
  await tx('readwrite', (s) => s.put(full));
  changed();
  return full;
}

export async function updateOutbox(item: OutboxItem): Promise<void> {
  await tx('readwrite', (s) => s.put(item));
  changed();
}

export async function removeFromOutbox(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
  changed();
}
