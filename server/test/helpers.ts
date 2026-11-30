import { readFileSync } from 'node:fs';
import { encodeWav, parseWav } from '../src/wav.ts';

export const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

/**
 * Synthetic 16 kHz mono WAV: 1.5 s tone bursts separated by 0.5 s silences,
 * so a splitter has quiet points to cut at.
 */
export function makeSpeechLikeWav(seconds: number, sampleRate = 16000): Buffer {
  const frames = Math.floor(seconds * sampleRate);
  const pcm = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const voiced = t % 2 < 1.5;
    const s = voiced ? Math.sin(2 * Math.PI * 220 * t) * 0.5 * 32767 : 0;
    pcm.writeInt16LE(Math.round(s), i * 2);
  }
  return encodeWav(pcm, sampleRate, 1, 16);
}

export interface CapturedCall {
  url: string;
  headers: Record<string, string>;
  fields: Record<string, string>;
  file: { name: string; type: string; bytes: Buffer; durationSec: number | null };
}

/** A fetch stand-in that records each Sarvam request and answers with `reply(i, call)`. */
export function mockSarvam(reply: (i: number, call: CapturedCall) => Response | Promise<Response>) {
  const calls: CapturedCall[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const form = init!.body as FormData;
    const fields: Record<string, string> = {};
    let file: CapturedCall['file'] | null = null;
    for (const [k, v] of form.entries()) {
      if (typeof v === 'string') fields[k] = v;
      else {
        const bytes = Buffer.from(await v.arrayBuffer());
        file = { name: (v as File).name, type: v.type, bytes, durationSec: parseWav(bytes)?.durationSec ?? null };
      }
    }
    const call: CapturedCall = {
      url: String(input),
      headers: Object.fromEntries(new Headers(init!.headers).entries()),
      fields,
      file: file!,
    };
    calls.push(call);
    return reply(calls.length - 1, call);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
