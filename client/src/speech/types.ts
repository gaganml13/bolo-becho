export type SttProvider = 'sarvam' | 'browser';

export interface SttResult {
  text: string;
  /** BCP-47, e.g. "hi-IN" */
  language: string | null;
  /**
   * 0..1, or null when the engine gives no score.
   * Sarvam: language-detection probability. Browser: SpeechRecognition confidence.
   */
  confidence: number | null;
  provider: SttProvider;
}
