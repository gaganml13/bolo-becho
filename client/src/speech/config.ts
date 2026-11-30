/** Tunables for the voice pipeline. */
export const SPEECH_CONFIG = {
  /** Stop automatically after this much continuous silence */
  silenceMs: 5_000,
  /** Hard cap on one recording */
  maxMs: 60_000,
  /** Below this the transcript is treated as unreliable and the user is re-prompted */
  minConfidence: 0.6,
  /** Transcripts with fewer user-perceived characters than this count as "too short" */
  minChars: 4,
  /** Automatic re-listen attempts after a poor result before giving up */
  maxRetries: 2,
  /** Absolute RMS floor for "someone is speaking" (0..1 full scale) */
  voiceRms: 0.02,
  /** Speech must also exceed the running noise floor by this factor */
  voiceOverNoise: 2.5,
  /** Sample rate sent to the server (Sarvam recommends 16 kHz) */
  uploadSampleRate: 16_000,
} as const;
