import { useEffect, useState } from 'react';
import { requestExtract } from '../photo/extract';
import { analysePhoto } from '../photo/vision';
import { createListing, getStoredSeller, publishListing, uploadPhoto } from '../shop/api';
import { assessQuality } from '../speech/quality';
import { transcribeOnServer } from '../speech/serverStt';
import { listOutbox, removeFromOutbox, subscribeOutbox, updateOutbox, type CaptureItem, type OutboxItem, type PublishItem } from './outbox';

// Sends the outbox when the network comes back: on start, on the `online` event, when the app
// returns to the foreground, and every 15 s while something is waiting (with per-item backoff).

export type SyncEvent =
  | { type: 'published'; listingId: string; title: string }
  | { type: 'draft_created'; listingId: string; title: string };

const eventListeners = new Set<(e: SyncEvent) => void>();
export function onSyncEvent(fn: (e: SyncEvent) => void): () => void {
  eventListeners.add(fn);
  return () => eventListeners.delete(fn);
}
const emit = (e: SyncEvent) => eventListeners.forEach((l) => l(e));

/** 15 s, 30 s, 1 min … capped at 10 min. */
const backoff = (attempts: number) => Math.min(10 * 60_000, 15_000 * 2 ** Math.max(0, attempts - 1));

type Outcome = 'retry' | 'needs_seller' | { failed: string };

/** Network trouble, server overload and timeouts are retried; other refusals need the seller. */
function classify(err: unknown): Outcome {
  if (!navigator.onLine) return 'retry';
  const status = (err as { status?: unknown })?.status;
  if (typeof status === 'number') {
    if (status === 401) return 'needs_seller';
    if (status === 0 || status === 408 || status === 429 || status >= 500) return 'retry';
    return { failed: err instanceof Error ? err.message : `HTTP ${status}` };
  }
  return 'retry'; // TypeError (fetch failed), AbortError/TimeoutError
}

async function processCapture(item: CaptureItem): Promise<void> {
  // Recorded audio can only be transcribed by the server (Sarvam). Without it the photo is kept
  // and the seller is asked to describe the item again.
  const status = await fetch('/api/stt/status', { cache: 'no-store' }).then((r) => r.json() as Promise<{ provider?: string }>);
  if (status.provider !== 'sarvam') {
    await updateOutbox({ ...item, state: 'needs_speech', lastError: 'Speech-to-text is not configured on the server' });
    return;
  }
  const stt = await transcribeOnServer(item.audio, AbortSignal.timeout(60_000));
  if (assessQuality(stt)) {
    await updateOutbox({ ...item, state: 'needs_speech', lastError: 'The recording was unclear' });
    return;
  }
  const vision = item.photo ? await analysePhoto(item.photo) : null;
  const { listing } = await requestExtract(stt.text, item.language, vision);
  let id = item.savedId;
  if (!id) {
    id = (await createListing(listing, stt.text, stt.confidence)).id;
    await updateOutbox({ ...item, savedId: id });
  }
  if (item.photo) await uploadPhoto(id, item.photo);
  await removeFromOutbox(item.id);
  emit({ type: 'draft_created', listingId: id, title: listing.title_local });
}

async function processPublish(item: PublishItem): Promise<void> {
  let id = item.savedId;
  if (!id) {
    id = (await createListing(item.fields, item.transcript, item.confidence)).id;
    await updateOutbox({ ...item, savedId: id });
  }
  await uploadPhoto(id, item.photo);
  try {
    await publishListing(id);
    emit({ type: 'published', listingId: id, title: item.fields.title_local });
  } catch (err) {
    // Saved but not publishable (e.g. missing price): it stays a draft in My Shop.
    if ((err as { status?: number }).status !== 422) throw err;
    emit({ type: 'draft_created', listingId: id, title: item.fields.title_local });
  }
  await removeFromOutbox(item.id);
}

let running: Promise<void> | null = null;

/**
 * Sends everything that is due. Single-flight: concurrent calls share one run.
 * (The guard is cleared in a `.finally` so it can't be cleared before it's set when a run finishes
 * synchronously, e.g. while offline.)
 */
export function syncOutbox(force = false): Promise<void> {
  running ??= runSync(force).finally(() => {
    running = null;
  });
  return running;
}

async function runSync(force: boolean): Promise<void> {
  if (!navigator.onLine) return;
  for (const item of await listOutbox()) {
    if (!navigator.onLine) break;
    if (item.state === 'needs_speech' || (item.state === 'failed' && !force)) continue;
    if (!force && item.nextAttemptAt > Date.now()) continue;
    if (!getStoredSeller()) {
      await updateOutbox({ ...item, lastError: 'needs_seller' });
      continue;
    }
    const sending: OutboxItem = { ...item, state: 'sending', attempts: item.attempts + 1 };
    await updateOutbox(sending);
    try {
      if (sending.kind === 'capture') await processCapture(sending);
      else await processPublish(sending);
    } catch (err) {
      const outcome = classify(err);
      const fresh = (await listOutbox()).find((x) => x.id === item.id) ?? sending; // keep a savedId set mid-way
      if (outcome === 'retry') {
        await updateOutbox({ ...fresh, state: 'pending', nextAttemptAt: Date.now() + backoff(sending.attempts), lastError: String((err as Error)?.message ?? err) });
      } else if (outcome === 'needs_seller') await updateOutbox({ ...fresh, state: 'pending', lastError: 'needs_seller' });
      else await updateOutbox({ ...fresh, state: 'failed', lastError: outcome.failed });
    }
  }
}

/** Retry one item (or all) now, ignoring backoff; failed items are retried too. */
export async function retryOutbox(id?: string): Promise<void> {
  for (const item of await listOutbox()) {
    if (id && item.id !== id) continue;
    if (item.state === 'failed' || item.state === 'pending') await updateOutbox({ ...item, state: 'pending', nextAttemptAt: 0 });
  }
  await syncOutbox(true);
}

let started = false;
/** Wires the automatic retries; call once at startup. */
export function startOutboxSync() {
  if (started) return;
  started = true;
  // Anything left "sending" by a closed tab goes back to pending.
  void listOutbox()
    .then((items) => Promise.all(items.filter((i) => i.state === 'sending').map((i) => updateOutbox({ ...i, state: 'pending' }))))
    .catch(() => {})
    .then(() => syncOutbox());
  window.addEventListener('online', () => void syncOutbox(true));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncOutbox());
  window.setInterval(() => void syncOutbox(), 15_000);
}

/** Live outbox contents for the UI. */
export function useOutbox(): OutboxItem[] {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void listOutbox().then((x) => live && setItems(x)).catch(() => {});
    load();
    const off = subscribeOutbox(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return items;
}
