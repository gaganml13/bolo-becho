import { test } from 'vitest';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp, type AppConfig } from '../src/app.ts';
import { fixture, json, mockSarvam } from './helpers.ts';

async function withServer(config: AppConfig, fn: (base: string) => Promise<void>) {
  const server = createApp(config).listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const postAudio = (base: string, body: Buffer, type = 'audio/wav') =>
  fetch(`${base}/api/stt`, { method: 'POST', headers: { 'content-type': type }, body: new Uint8Array(body) });

test('without a key: status says browser, POST returns 503 stt_unconfigured', async () => {
  await withServer({}, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/stt/status`)).json(), { provider: 'browser' });
    const res = await postAudio(base, fixture('hi.wav'));
    assert.equal(res.status, 503);
    assert.equal(((await res.json()) as { error: string }).error, 'stt_unconfigured');
  });
});

test('with a key: Hindi and Kannada samples return {text, language, confidence}', async () => {
  const byDuration = (d: number | null) =>
    d! > 7
      ? { transcript: 'यह लाल बनारसी सिल्क दुपट्टा है', language_code: 'hi-IN', language_probability: 0.96 }
      : { transcript: 'ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ', language_code: 'kn-IN', language_probability: 0.88 };
  const { fetchImpl } = mockSarvam((_i, call) => json(byDuration(call.file.durationSec)));

  await withServer({ sarvamApiKey: 'k', fetchImpl }, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/stt/status`)).json(), { provider: 'sarvam' });

    const hi = (await (await postAudio(base, fixture('hi.wav'))).json()) as Record<string, unknown>;
    assert.equal(hi.text, 'यह लाल बनारसी सिल्क दुपट्टा है');
    assert.equal(hi.language, 'hi-IN');
    assert.equal(hi.confidence, 0.96);
    assert.equal(hi.provider, 'sarvam');

    const kn = (await (await postAudio(base, fixture('kn.wav'))).json()) as Record<string, unknown>;
    assert.equal(kn.text, 'ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ');
    assert.equal(kn.language, 'kn-IN');
    assert.equal(kn.confidence, 0.88);
  });
});

test('empty body → 400, wrong content type → 400, oversized → 413', async () => {
  const { fetchImpl } = mockSarvam(() => json({}));
  await withServer({ sarvamApiKey: 'k', fetchImpl }, async (base) => {
    assert.equal((await postAudio(base, Buffer.alloc(0))).status, 400);
    assert.equal((await postAudio(base, fixture('hi.wav'), 'text/plain')).status, 400);
    const big = await postAudio(base, Buffer.alloc(9 * 1024 * 1024));
    assert.equal(big.status, 413);
    assert.equal(((await big.json()) as { error: string }).error, 'audio_too_large');
  });
});

test('upstream auth failure surfaces as 502 stt_auth with JSON body', async () => {
  const { fetchImpl } = mockSarvam(() => json({ error: { message: 'Invalid API key' } }, 403));
  await withServer({ sarvamApiKey: 'bad', fetchImpl }, async (base) => {
    const res = await postAudio(base, fixture('kn.wav'));
    assert.equal(res.status, 502);
    assert.equal(((await res.json()) as { error: string }).error, 'stt_auth');
  });
});
