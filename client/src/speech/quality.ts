import { SPEECH_CONFIG } from './config';
import type { SttResult } from './types';

/** Counts user-perceived characters, so a Devanagari/Kannada syllable with matras counts once. */
export function graphemeCount(text: string): number {
  const letters = text.replace(/[\s\p{P}\p{S}]/gu, '');
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    let n = 0;
    for (const _ of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(letters)) n++;
    return n;
  }
  return letters.length;
}

export type QualityIssue = 'empty' | 'too_short' | 'low_confidence' | null;

/** Why a transcript should be re-recorded, or null if it is usable. */
export function assessQuality(
  result: Pick<SttResult, 'text' | 'confidence'>,
  minConfidence: number = SPEECH_CONFIG.minConfidence,
  minChars: number = SPEECH_CONFIG.minChars,
): QualityIssue {
  const chars = graphemeCount(result.text);
  if (chars === 0) return 'empty';
  if (chars < minChars) return 'too_short';
  if (result.confidence !== null && result.confidence < minConfidence) return 'low_confidence';
  return null;
}
