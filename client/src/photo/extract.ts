import type { VisionResult } from './vision';
import { toPhotoAttributes } from './vision';

export interface Listing {
  product_name: string | null;
  category: string;
  material: string | null;
  colour: string | null;
  size: string | null;
  price_inr: number | null;
  quantity: number | null;
  unit: string | null;
  features: string[];
  handmade: boolean | null;
  title_en: string;
  title_local: string;
  description_en: string;
  description_local: string;
  field_confidence: Record<string, number>;
}

export interface ExtractWarning {
  code: string;
  field?: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

/** The seller said one thing and the photo shows another. */
export interface PhotoConflict {
  field: 'colour' | 'item';
  spoken: { value: string; word: string; label: string };
  photo: { value: string; label: string };
  /** Already in the seller's language: "आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?" */
  question: string;
}

export interface ExtractResponse {
  listing: Listing;
  warnings: ExtractWarning[];
  source: 'llm' | 'rules';
  conflicts: PhotoConflict[];
}

export interface Confirmed {
  colour?: string;
  item_type?: string;
}

export async function requestExtract(
  transcript: string,
  language: string,
  vision: VisionResult | null,
  confirmed?: Confirmed,
): Promise<ExtractResponse> {
  const res = await fetch('/api/extract', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ transcript, language, photo: toPhotoAttributes(vision), confirmed }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw Object.assign(new Error(`extract failed: ${res.status}`), { status: res.status });
  const body = (await res.json()) as ExtractResponse;
  return { ...body, conflicts: body.conflicts ?? [] };
}
