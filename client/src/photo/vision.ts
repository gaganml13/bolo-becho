/** What /api/vision sees in the photo. Any field may be null. */
export interface VisionResult {
  item_type: string | null;
  colour: string | null;
  material_guess: string | null;
}

let status: Promise<boolean> | null = null;

/** Asked once per session, so a server without a key never receives the upload. */
function visionAvailable(): Promise<boolean> {
  status ??= fetch('/api/vision/status')
    .then((r) => (r.ok ? r.json() : { available: false }))
    .then((j: { available?: unknown }) => j.available === true)
    .catch(() => {
      status = null; // network blip: ask again next time
      return false;
    });
  return status;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * Sends the (already compressed) photo to /api/vision.
 * Never throws: offline, no key, timeout, server error or an odd reply all resolve to null,
 * and the listing flow carries on without photo attributes.
 */
export async function analysePhoto(photo: Blob, timeoutMs = 20_000): Promise<VisionResult | null> {
  try {
    if (!navigator.onLine || !(await visionAvailable())) return null;
    const res = await fetch('/api/vision', {
      method: 'POST',
      headers: { 'content-type': photo.type || 'image/jpeg' },
      body: photo,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Record<string, unknown>;
    const out = { item_type: str(j.item_type), colour: str(j.colour), material_guess: str(j.material_guess) };
    return out.item_type || out.colour || out.material_guess ? out : null;
  } catch {
    return null;
  }
}

/** /api/extract's `photo` field. */
export function toPhotoAttributes(v: VisionResult | null) {
  if (!v) return undefined;
  const photo: { item_type?: string; colour?: string; material?: string } = {};
  if (v.item_type) photo.item_type = v.item_type;
  if (v.colour) photo.colour = v.colour;
  if (v.material_guess) photo.material = v.material_guess;
  return Object.keys(photo).length ? photo : undefined;
}
