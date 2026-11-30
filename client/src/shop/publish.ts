import { clearDraft, getDraftListing, getDraftMeta, getDraftPhoto, markDraftSaved } from '../photo/draft';
import { addToOutbox } from '../offline/outbox';
import { ApiError, createListing, publishListing, uploadPhoto } from './api';

/**
 * Saves the draft from Camera → Speak → Preview as a listing, uploads its photo and publishes it.
 * Safe to retry: once the listing exists its id is remembered, so a second tap doesn't duplicate it.
 * Returns the listing id for /p/:id.
 */
export async function publishDraft(): Promise<string> {
  const draft = getDraftListing();
  const meta = getDraftMeta();
  const photo = getDraftPhoto();
  if (!draft) throw new ApiError(0, 'no_draft', 'Nothing to publish');
  if (!photo) throw new ApiError(0, 'no_photo', 'The photo is gone (page reloaded); take it again');

  let id = meta?.savedId;
  if (!id) {
    id = (await createListing(draft.listing, meta?.transcript ?? '', meta?.confidence ?? null)).id;
    markDraftSaved(id);
  }
  await uploadPhoto(id, photo.blob);
  await publishListing(id);
  clearDraft();
  return id;
}

/**
 * Offline: puts the reviewed draft (fields + photo) in the outbox; it is published automatically
 * when the network is back. Keeps a listing id if one was already created, so it isn't duplicated.
 */
export async function queueDraftForPublish(): Promise<void> {
  const draft = getDraftListing();
  const meta = getDraftMeta();
  const photo = getDraftPhoto();
  if (!draft) throw new ApiError(0, 'no_draft', 'Nothing to publish');
  if (!photo) throw new ApiError(0, 'no_photo', 'The photo is gone (page reloaded); take it again');
  await addToOutbox(
    { kind: 'publish', fields: draft.listing, transcript: meta?.transcript ?? '', confidence: meta?.confidence ?? null, photo: photo.blob },
    { savedId: meta?.savedId },
  );
  clearDraft();
}

/** A short Hindi + English message for the preview screen. */
export function publishErrorText(e: unknown): { hi: string; en: string } {
  if (!(e instanceof ApiError)) return { hi: 'कुछ गड़बड़ हुई, फिर कोशिश करें', en: 'Something went wrong, try again' };
  switch (e.code) {
    case 'offline':
      return { hi: 'इंटरनेट नहीं है, नेट आने पर फिर दबाइए', en: 'No internet. Tap again when you are online' };
    case 'no_photo':
      return { hi: 'फ़ोटो नहीं मिली, फिर से फ़ोटो लीजिए', en: e.message };
    case 'not_ready':
      return { hi: 'लिस्टिंग अधूरी है', en: e.problems.map((p) => p.message).join(' • ') || e.message };
    default:
      return { hi: 'सेव नहीं हुआ, फिर कोशिश करें', en: e.message };
  }
}
