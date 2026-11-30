import type { Listing, ExtractWarning } from '../photo/extract';

// Seller identity (kept on this phone) and the shop API.

export interface StoredSeller {
  id: string;
  name: string;
  phone: string;
  language: string;
  village: string | null;
  /** Device token from registration; sent as a Bearer token. No passwords in the prototype. */
  token: string;
}

const SELLER_KEY = 'bb.seller';

export function getStoredSeller(): StoredSeller | null {
  try {
    const s = JSON.parse(localStorage.getItem(SELLER_KEY) ?? 'null') as StoredSeller | null;
    return s?.id && s.token ? s : null;
  } catch {
    return null;
  }
}

export const saveSeller = (s: StoredSeller) => localStorage.setItem(SELLER_KEY, JSON.stringify(s));
export const forgetSeller = () => localStorage.removeItem(SELLER_KEY);

export interface ListingView {
  id: string;
  status: 'draft' | 'published' | 'archived';
  fields: Listing;
  photo_url: string | null;
  created_at: string;
  /** Sample listing: show a "Demo" badge and no WhatsApp order button */
  demo?: boolean;
  seller: { name: string; village: string | null; phone: string; language: string };
  /** Owner only */
  transcript?: string;
  confidence?: number | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly problems: ExtractWarning[] = [],
  ) {
    super(message);
  }
}

async function api<T>(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const seller = getStoredSeller();
  if (init.auth !== false && seller) headers.set('authorization', `Bearer ${seller.token}`);
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(30_000) });
  } catch {
    throw new ApiError(0, 'offline', 'Network unavailable');
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401) forgetSeller(); // token no longer valid (e.g. server data reset): register again
    throw new ApiError(res.status, String(data.error ?? 'error'), String(data.message ?? res.statusText), (data.problems as ExtractWarning[]) ?? []);
  }
  return data as T;
}

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Onboarding answer → value ("Mera naam Sunita hai" → "Sunita"); null if nothing usable was heard. */
export async function parseAnswer(field: 'name' | 'phone' | 'village', text: string): Promise<string | null> {
  const r = await api<{ value: string | null }>('/api/onboarding/parse', { ...json({ field, text }), auth: false });
  return r.value;
}

export async function registerSeller(s: { name: string; phone: string; language: string; village: string | null }): Promise<StoredSeller> {
  const r = await api<{ seller: Omit<StoredSeller, 'token'>; token: string }>('/api/sellers', { ...json(s), auth: false });
  const stored = { ...r.seller, token: r.token };
  saveSeller(stored);
  return stored;
}

export const createListing = (fields: Listing, transcript: string, confidence: number | null) =>
  api<ListingView>('/api/listings', json({ fields, transcript, confidence }));

export const uploadPhoto = (id: string, photo: Blob) =>
  api<ListingView>(`/api/listings/${encodeURIComponent(id)}/photo`, { method: 'PUT', headers: { 'content-type': photo.type || 'image/jpeg' }, body: photo });

export const publishListing = (id: string) => api<ListingView>(`/api/listings/${encodeURIComponent(id)}/publish`, { method: 'POST' });

export const fetchListing = (id: string) => api<ListingView>(`/api/listings/${encodeURIComponent(id)}`);

export const fetchShop = () => api<{ seller: Omit<StoredSeller, 'token'>; listings: ListingView[] }>('/api/shop');

/** The seeded sample listings (public). */
export const fetchDemo = () => api<{ listings: ListingView[] }>('/api/demo', { auth: false });

/** Copies the sample listings into this seller's (empty) shop. */
export const addDemoToShop = () => api<{ listings: ListingView[] }>('/api/shop/demo', { method: 'POST' });

export interface CommandResult {
  intent: 'show_shop' | 'set_price' | 'sold' | 'unknown';
  status: 'applied' | 'needs_choice' | 'invalid' | 'not_understood';
  code?: string;
  reply: string;
  listing?: ListingView;
  candidates?: Array<{ id: string; title: string }>;
}

export const runShopCommand = (text: string, language: string, listingId?: string) =>
  api<CommandResult>('/api/shop/command', json({ text, language, listing_id: listingId }));

// ---- links ----

export const listingUrl = (id: string) => `${window.location.origin}/p/${id}`;

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** wa.me link to the seller with the order prefilled (in the seller's language, plus English). */
export function whatsappOrderLink(l: Pick<ListingView, 'id' | 'fields' | 'seller'>): string {
  const f = l.fields;
  const price = f.price_inr !== null ? ` — ${inr(f.price_inr)}` : '';
  const lang = l.seller.language.split('-')[0];
  const hello =
    lang === 'kn' ? `ನಮಸ್ಕಾರ, ನನಗೆ ಇದು ಬೇಕು: ${f.title_local}${price}` : lang === 'en' ? '' : `नमस्ते, मुझे यह चाहिए: ${f.title_local}${price}`;
  const text = [hello, `Hello! I'd like to order: ${f.title_en}${price}`, listingUrl(l.id)].filter(Boolean).join('\n');
  return `https://wa.me/91${l.seller.phone}?text=${encodeURIComponent(text)}`;
}

/** wa.me share link (no number: WhatsApp asks whom to send it to). */
export function whatsappShareLink(l: Pick<ListingView, 'id' | 'fields'>): string {
  const f = l.fields;
  const price = f.price_inr !== null ? ` ${inr(f.price_inr)}` : '';
  const text = `${f.title_local}${price}\n${f.title_en}\n${listingUrl(l.id)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
