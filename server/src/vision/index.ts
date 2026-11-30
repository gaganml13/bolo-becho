import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod';

export const VISION_MODEL = 'claude-opus-5-5';

/** Basic colour names the photo classifier may return; the conflict check and localisation key on these. */
export const PHOTO_COLOURS = [
  'red', 'maroon', 'pink', 'orange', 'yellow', 'golden', 'green', 'blue', 'purple',
  'brown', 'beige', 'white', 'grey', 'black', 'silver', 'multicolour',
] as const;
export type PhotoColour = (typeof PHOTO_COLOURS)[number];

export const VisionSchema = z.object({
  item_type: z
    .string()
    .nullable()
    .describe('The product for sale as one or two lowercase English words, using Indian names where they fit: "saree", "dupatta", "kurta", "jhola bag", "bangles", "diya", "laddoo". null if no product is clearly visible.'),
  colour: z.enum(PHOTO_COLOURS).nullable().describe('Dominant colour of the product itself (not the background). "multicolour" when no single colour dominates. null if unclear.'),
  material_guess: z
    .string()
    .nullable()
    .describe('Likely main material as one lowercase English word, e.g. "silk", "cotton", "terracotta", "brass", "wood", "jute". null if you cannot tell.'),
});
export type VisionResult = z.infer<typeof VisionSchema>;

export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp';

/** Identifies the image format from its first bytes; the Content-Type header is not trusted. */
export function sniffImageType(buf: Buffer): ImageMediaType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export class VisionError extends Error {}

const SYSTEM_PROMPT = `You look at a product photo taken on a phone by a small Indian seller (artisans, weavers, home cooks) and say what is being sold.
Describe only the main item, ignoring the background, hands and other objects. Be literal: if you are not reasonably sure, use null rather than guessing.`;

/**
 * Photo → { item_type, colour, material_guess } with Claude vision and structured outputs.
 * Throws Anthropic.APIError for API problems and VisionError when the reply is unusable; callers treat both as "no attributes".
 */
export async function analysePhoto(
  client: Anthropic,
  image: Buffer,
  mediaType: ImageMediaType,
  opts: { model?: string } = {},
): Promise<{ result: VisionResult; model: string }> {
  const response = await client.beta.messages.parse({
    model: opts.model ?? VISION_MODEL,
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: image.toString('base64') } },
          { type: 'text', text: 'What product is this seller listing?' },
        ],
      },
    ],
    output_config: { format: betaZodOutputFormat(VisionSchema), effort: 'low' },
  });
  if (response.stop_reason === 'refusal') throw new VisionError('Model declined the photo');
  if (!response.parsed_output) throw new VisionError(`No usable output (stop_reason ${response.stop_reason})`);
  const r = response.parsed_output;
  const clean = (s: string | null) => (s && s.trim() ? s.trim().toLowerCase().slice(0, 60) : null);
  return { result: { item_type: clean(r.item_type), colour: r.colour, material_guess: clean(r.material_guess) }, model: response.model };
}
