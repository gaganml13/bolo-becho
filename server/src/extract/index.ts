import Anthropic from '@anthropic-ai/sdk';
import { extractWithLlm, LlmOutputError, LlmRefusalError } from './llm.ts';
import { normaliseNumbers, type Normalised } from './normalise.ts';
import { detectPhotoConflicts, type PhotoConflict } from './photo.ts';
import { extractWithRules } from './rules.ts';
import { sanityCheck } from './sanity.ts';
import type { ExtractRequest, ExtractWarning, Listing } from './schema.ts';

export interface ExtractResult {
  listing: Listing;
  warnings: ExtractWarning[];
  /** Which extractor produced the listing */
  source: 'llm' | 'rules';
  model?: string;
  normalised: Normalised;
  /** Spoken colour/item disagrees with the photo: ask the seller `question`, then re-extract with `confirmed`. */
  conflicts: PhotoConflict[];
}

export interface ExtractDeps {
  /** Present when an LLM key is configured; otherwise the rule-based extractor is used. */
  llm?: Anthropic;
  model?: string;
  effort?: 'low' | 'medium' | 'high';
  log?: (msg: string) => void;
}

/**
 * transcript (+ language, + optional photo attributes) → listing JSON.
 * Normaliser first, then Claude (structured outputs + zod) when configured, else rules.
 * If the LLM is unavailable or returns bad output twice, falls back to rules and says so in `warnings`.
 */
export async function extractListing(req: ExtractRequest, deps: ExtractDeps = {}): Promise<ExtractResult> {
  const normalised = normaliseNumbers(req.transcript);
  const conflicts = detectPhotoConflicts(req.transcript, req.language, req.photo, req.confirmed);
  const fallbackWarnings: ExtractWarning[] = [];

  if (deps.llm) {
    try {
      const { listing, model } = await extractWithLlm(
        deps.llm,
        { transcript: req.transcript, language: req.language, normalised, photo: req.photo, confirmed: req.confirmed },
        { model: deps.model, effort: deps.effort },
      );
      return { listing, warnings: sanityCheck(listing, normalised.mentions), source: 'llm', model, normalised, conflicts };
    } catch (err) {
      if (err instanceof LlmOutputError || err instanceof LlmRefusalError) {
        deps.log?.(`[extract] ${err.message}; using rules`);
        fallbackWarnings.push({ code: 'llm_invalid_output', severity: 'info', message: 'AI extraction failed; used rule-based extraction' });
      } else if (err instanceof Anthropic.APIError) {
        deps.log?.(`[extract] LLM error ${err.status ?? ''} ${err.name}; using rules`);
        fallbackWarnings.push({ code: 'llm_unavailable', severity: 'info', message: 'AI extraction unavailable; used rule-based extraction' });
      } else {
        throw err;
      }
    }
  }

  const { listing } = extractWithRules(req.transcript, req.language, req.photo, req.confirmed);
  return { listing, warnings: [...sanityCheck(listing, normalised.mentions), ...fallbackWarnings], source: 'rules', normalised, conflicts };
}
