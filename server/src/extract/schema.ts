import * as z from 'zod';

export const CATEGORIES = [
  'saree',
  'dupatta',
  'clothing',
  'bag',
  'jewellery',
  'pottery',
  'home_decor',
  'handicraft',
  'toy',
  'food',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const UNITS = ['piece', 'set', 'pair', 'box', 'dozen', 'g', 'kg', 'ml', 'litre', 'metre'] as const;
export type Unit = (typeof UNITS)[number];

const confidence = z.number().describe('0 = not stated, 0.3 = guess, 0.6 = inferred, 0.9+ = said explicitly');

export const FieldConfidenceSchema = z.object({
  product_name: confidence,
  category: confidence,
  material: confidence,
  colour: confidence,
  size: confidence,
  price_inr: confidence,
  quantity: confidence,
  unit: confidence,
  handmade: confidence,
});

/**
 * The listing shape. This exact schema is sent to Claude as the structured-output format,
 * so it only uses constructs structured outputs supports (no numeric bounds); range checks
 * live in `ListingValidator` below.
 */
export const ListingSchema = z.object({
  product_name: z.string().nullable().describe('Product name in the words the seller used, or null if not said'),
  category: z.enum(CATEGORIES),
  material: z.string().nullable().describe('Main material in English, e.g. "silk", "terracotta"'),
  colour: z.string().nullable().describe('Colour(s) in English, e.g. "red" or "red, green"'),
  size: z.string().nullable().describe('Size as stated: "XL", "6 m", "free size", "12 inch"'),
  price_inr: z.number().nullable().describe('Selling price in rupees for one item/pack, or null if not said'),
  quantity: z.number().nullable().describe('How much is offered: items in stock, or pack weight/volume for loose goods'),
  unit: z.enum(UNITS).nullable().describe('Unit of quantity'),
  features: z.array(z.string()).describe('Short English feature phrases the seller mentioned, e.g. "zari work"'),
  handmade: z.boolean().nullable().describe('true if the seller says it is handmade/handwoven; null if not mentioned'),
  title_en: z.string().describe('Short English listing title, at most 80 characters'),
  title_local: z.string().describe("Listing title in the seller's language and native script"),
  description_en: z.string().describe('1–2 factual English sentences using only what the seller said'),
  description_local: z.string().describe("The same description in the seller's language and native script"),
  field_confidence: FieldConfidenceSchema,
});
export type Listing = z.infer<typeof ListingSchema>;

/** Stricter checks applied to every listing, from Claude or from the rule-based extractor. */
export const ListingValidator = ListingSchema.superRefine((l, ctx) => {
  if (l.price_inr !== null && !(l.price_inr >= 0 && l.price_inr <= 10_000_000)) {
    ctx.addIssue({ code: 'custom', path: ['price_inr'], message: 'price_inr must be between 0 and 1,00,00,000' });
  }
  if (l.quantity !== null && !(l.quantity >= 0 && l.quantity <= 1_000_000)) {
    ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'quantity must be between 0 and 10,00,000' });
  }
  if (l.quantity !== null && l.unit === null) {
    ctx.addIssue({ code: 'custom', path: ['unit'], message: 'unit is required when quantity is set' });
  }
  for (const [field, c] of Object.entries(l.field_confidence)) {
    if (!(c >= 0 && c <= 1)) ctx.addIssue({ code: 'custom', path: ['field_confidence', field], message: 'must be between 0 and 1' });
  }
  if (l.title_en.length > 120) ctx.addIssue({ code: 'custom', path: ['title_en'], message: 'title_en is too long' });
  if (!l.title_en.trim()) ctx.addIssue({ code: 'custom', path: ['title_en'], message: 'title_en is empty' });
});

/** Optional attributes from a photo classifier; the seller's spoken words always win. */
export const PhotoAttributesSchema = z
  .object({
    /** From /api/vision: "jhola bag", "saree" */
    item_type: z.string().max(60).optional(),
    category: z.string().max(40).optional(),
    colour: z.string().max(60).optional(),
    material: z.string().max(60).optional(),
    labels: z.array(z.string().max(60)).max(20).optional(),
  })
  .strict();
export type PhotoAttributes = z.infer<typeof PhotoAttributesSchema>;

export const ExtractRequestSchema = z
  .object({
    transcript: z.string().trim().min(1, 'transcript is empty').max(4000),
    language: z
      .string()
      .regex(/^[a-z]{2,3}(-[A-Z]{2})?$/, 'language must be a BCP-47 tag like "hi-IN"')
      .default('hi-IN'),
    photo: PhotoAttributesSchema.optional(),
    /** The seller's answer to a photo-conflict question; overrides both transcript and photo. */
    confirmed: z
      .object({ colour: z.string().trim().min(1).max(40).optional(), item_type: z.string().trim().min(1).max(60).optional() })
      .strict()
      .optional(),
  })
  .strict();
export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;

export type WarningCode =
  | 'missing_required'
  | 'price_too_low'
  | 'price_too_high'
  | 'quantity_implausible'
  | 'price_conflict'
  | 'llm_unavailable'
  | 'llm_invalid_output';

export interface ExtractWarning {
  code: WarningCode;
  field?: keyof Listing;
  severity: 'error' | 'warning' | 'info';
  message: string;
}
