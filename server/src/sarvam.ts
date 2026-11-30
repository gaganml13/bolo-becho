import { parseWav, splitWav, type WavChunk } from './wav.ts';

export const SARVAM_DEFAULT_URL = 'https://api.sarvam.ai/speech-to-text';
export const SARVAM_DEFAULT_MODEL = 'saaras:v4';
/** Sarvam's synchronous REST endpoint rejects audio longer than 30 s. */
const SARVAM_MAX_SEC = 30;
/** Client caps recordings at 60 s; allow a little slack for encoder padding. */
export const MAX_AUDIO_SEC = 62;

export interface SttResult {
  text: string;
  /** BCP-47 code of the predominant language, e.g. "hi-IN"; null if none detected */
  language: string | null;
  /**
   * 0..1. Sarvam returns no transcription confidence; this is its
   * `language_probability` (confidence in the auto-detected language),
   * duration-weighted across chunks. null when Sarvam omits it.
   */
  confidence: number | null;
  provider: 'sarvam';
  durationSec: number | null;
}

export class SttError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface SarvamOptions {
  apiKey: string;
  apiUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

interface SarvamResponse {
  request_id?: string | null;
  transcript?: string;
  language_code?: string | null;
  language_probability?: number | null;
}

/**
 * Transcribes audio with Sarvam (auto language detection, code-mixed output).
 * PCM WAV input longer than 30 s is split at quiet points and sent as several
 * requests; other formats are forwarded as-is (Sarvam auto-detects WebM, MP3, …).
 */
export async function transcribeWithSarvam(audio: Buffer, contentType: string, opts: SarvamOptions): Promise<SttResult> {
  const info = parseWav(audio);
  if (info && info.durationSec > MAX_AUDIO_SEC) {
    throw new SttError(413, 'audio_too_long', `Audio is ${info.durationSec.toFixed(1)} s; the limit is 60 s`);
  }
  if (info && info.durationSec < 0.2) {
    throw new SttError(400, 'audio_too_short', 'Audio is too short to transcribe');
  }

  const chunks: WavChunk[] = info
    ? splitWav(audio, info, SARVAM_MAX_SEC - 1)
    : [{ wav: audio, durationSec: NaN }];
  const fileType = info ? 'audio/wav' : contentType || 'application/octet-stream';
  const fileName = info ? 'audio.wav' : `audio.${extensionFor(fileType)}`;

  const parts = await Promise.all(chunks.map((c) => callSarvam(c.wav, fileType, fileName, opts)));
  return merge(parts, chunks, info?.durationSec ?? null);
}

async function callSarvam(file: Buffer, type: string, name: string, opts: SarvamOptions): Promise<SarvamResponse> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file)], { type }), name);
  form.append('model', opts.model ?? SARVAM_DEFAULT_MODEL);
  form.append('mode', 'codemix'); // keeps English words in Latin script inside Indic sentences
  form.append('language_code', 'unknown'); // auto-detect

  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(opts.apiUrl ?? SARVAM_DEFAULT_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': opts.apiKey },
      body: form,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    throw new SttError(timedOut ? 504 : 502, timedOut ? 'stt_timeout' : 'stt_unreachable', 'Could not reach the speech service');
  }

  if (!res.ok) {
    const detail = await readError(res);
    if (res.status === 401 || res.status === 403) throw new SttError(502, 'stt_auth', `Sarvam rejected the API key: ${detail}`);
    if (res.status === 429) throw new SttError(429, 'stt_rate_limited', `Sarvam rate limit or quota: ${detail}`);
    if (res.status === 400 || res.status === 422) throw new SttError(422, 'stt_bad_audio', `Sarvam could not process the audio: ${detail}`);
    throw new SttError(502, 'stt_upstream', `Sarvam error ${res.status}: ${detail}`);
  }
  return (await res.json()) as SarvamResponse;
}

async function readError(res: Response): Promise<string> {
  const body = await res.text().catch(() => '');
  try {
    const j = JSON.parse(body) as { error?: { message?: string }; detail?: unknown };
    return j.error?.message ?? (typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail ?? j));
  } catch {
    return body.slice(0, 200) || res.statusText;
  }
}

function merge(parts: SarvamResponse[], chunks: WavChunk[], totalSec: number | null): SttResult {
  const weight = (i: number) => (Number.isFinite(chunks[i].durationSec) ? chunks[i].durationSec : 1);

  const text = parts
    .map((p) => (p.transcript ?? '').trim())
    .filter(Boolean)
    .join(' ');

  // Predominant language = the one covering the most audio.
  const byLang = new Map<string, number>();
  parts.forEach((p, i) => {
    if (p.language_code) byLang.set(p.language_code, (byLang.get(p.language_code) ?? 0) + weight(i));
  });
  const language = [...byLang.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  let sum = 0;
  let w = 0;
  parts.forEach((p, i) => {
    if (typeof p.language_probability === 'number') {
      sum += p.language_probability * weight(i);
      w += weight(i);
    }
  });
  const confidence = w > 0 ? Math.round((sum / w) * 1000) / 1000 : null;

  return { text, language, confidence, provider: 'sarvam', durationSec: totalSec };
}

function extensionFor(type: string): string {
  if (type.includes('webm')) return 'webm';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
  if (type.includes('mpeg') || type.includes('mp3')) return 'mp3';
  return 'bin';
}
