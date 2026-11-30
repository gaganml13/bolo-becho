import type { CompressedPhoto } from './compress';
import type { ExtractResponse } from './extract';
import { analysePhoto, type VisionResult } from './vision';

// The listing being made in Camera → Speak → Preview. The photo lives in memory only;
// the extracted listing is also kept in sessionStorage so a reload of /preview still shows it.

export interface DraftPhoto extends CompressedPhoto {
  url: string;
}

interface Draft {
  photo?: DraftPhoto;
  /** Started as soon as the photo is taken, so it usually finishes while the seller is talking. */
  vision?: Promise<VisionResult | null>;
  visionResult?: VisionResult | null;
  extract?: ExtractResponse;
  meta?: DraftMeta;
}

/** What gets saved with the listing besides the extracted fields. */
export interface DraftMeta {
  transcript: string;
  /** STT confidence of the description recording */
  confidence: number | null;
  /** Set once the server has the listing, so a retried publish doesn't create a second one */
  savedId?: string;
}

type StoredDraft = ExtractResponse & { meta?: DraftMeta };

const STORAGE_KEY = 'bb.draft';
let draft: Draft = {};

export function setDraftPhoto(photo: CompressedPhoto): DraftPhoto {
  if (draft.photo) URL.revokeObjectURL(draft.photo.url);
  sessionStorage.removeItem(STORAGE_KEY);
  const next: Draft = { photo: { ...photo, url: URL.createObjectURL(photo.blob) } };
  next.vision = analysePhoto(photo.blob).then((r) => {
    next.visionResult = r;
    return r;
  });
  draft = next;
  return next.photo!;
}

export const getDraftPhoto = () => draft.photo;
export const getVisionPromise = () => draft.vision;

/** Waits at most `ms` more for photo analysis; null if it failed, was skipped or is too slow. */
export async function visionWithin(ms: number): Promise<VisionResult | null> {
  if (!draft.vision) return null;
  let timer: number | undefined;
  const timeout = new Promise<null>((r) => (timer = window.setTimeout(() => r(null), ms)));
  try {
    return await Promise.race([draft.vision, timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

export function setDraftListing(result: ExtractResponse, meta: DraftMeta) {
  draft.extract = result;
  draft.meta = meta;
  persist();
}

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...draft.extract, meta: draft.meta }));
  } catch {
    /* storage full or disabled: memory copy is enough */
  }
}

export function getDraftListing(): ExtractResponse | null {
  if (draft.extract) return draft.extract;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredDraft;
    draft.extract = stored;
    draft.meta = stored.meta;
    return stored;
  } catch {
    return null;
  }
}

export const getDraftMeta = (): DraftMeta | undefined => (getDraftListing(), draft.meta);

export function markDraftSaved(id: string) {
  if (!draft.meta) return;
  draft.meta.savedId = id;
  persist();
}

/** After publishing: the next photo starts a fresh listing. */
export function clearDraft() {
  if (draft.photo) URL.revokeObjectURL(draft.photo.url);
  draft = {};
  sessionStorage.removeItem(STORAGE_KEY);
}
