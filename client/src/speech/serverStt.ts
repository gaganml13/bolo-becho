import type { SttProvider, SttResult } from './types';

export class SttRequestError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let providerPromise: Promise<SttProvider> | null = null;

/** Asks the server whether Sarvam is configured. Cached; any failure means "use the browser". */
export function getSttProvider(): Promise<SttProvider> {
  providerPromise ??= fetch('/api/stt/status')
    .then((r) => (r.ok ? (r.json() as Promise<{ provider?: SttProvider }>) : { provider: 'browser' as const }))
    .then((j) => (j.provider === 'sarvam' ? 'sarvam' : 'browser'))
    .catch(() => 'browser' as const);
  return providerPromise;
}

/** Forget the cached provider (e.g. after the server reports it has no key). */
export function resetSttProvider(next?: SttProvider) {
  providerPromise = next ? Promise.resolve(next) : null;
}

export async function transcribeOnServer(audio: Blob, signal?: AbortSignal): Promise<SttResult> {
  let res: Response;
  try {
    res = await fetch('/api/stt', {
      method: 'POST',
      headers: { 'content-type': audio.type || 'audio/wav' },
      body: audio,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new SttRequestError(0, 'offline', 'Could not reach the server');
  }
  const body = (await res.json().catch(() => ({}))) as Partial<SttResult> & { error?: string; message?: string };
  if (!res.ok) throw new SttRequestError(res.status, body.error ?? 'error', body.message ?? res.statusText);
  return {
    text: (body.text ?? '').trim(),
    language: body.language ?? null,
    confidence: typeof body.confidence === 'number' ? body.confidence : null,
    provider: 'sarvam',
  };
}
