import { test } from 'vitest';
import assert from 'node:assert/strict';
import { SttError, transcribeWithSarvam } from '../src/sarvam.ts';
import { fixture, json, makeSpeechLikeWav, mockSarvam } from './helpers.ts';

const HI_TEXT = 'यह लाल बनारसी सिल्क दुपट्टा है, असली ज़री का काम है, और इसकी कीमत बारह सौ रुपये है।';
const KN_TEXT = 'ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಕೈಯಿಂದ ನೇಯ್ದದ್ದು, ಇದರ ಬೆಲೆ ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ.';

test('Hindi sample: sends auto-detect + codemix request and maps the response', async () => {
  const audio = fixture('hi.wav');
  const { fetchImpl, calls } = mockSarvam(() =>
    json({ request_id: 'r1', transcript: HI_TEXT, language_code: 'hi-IN', language_probability: 0.97 }),
  );
  const result = await transcribeWithSarvam(audio, 'audio/wav', { apiKey: 'test-key', fetchImpl });

  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(call.url, 'https://api.sarvam.ai/speech-to-text');
  assert.equal(call.headers['api-subscription-key'], 'test-key');
  assert.deepEqual(call.fields, { model: 'saaras:v4', mode: 'codemix', language_code: 'unknown' });
  assert.equal(call.file.name, 'audio.wav');
  assert.equal(call.file.type, 'audio/wav');
  assert.ok(call.file.bytes.equals(audio), 'uploads the WAV unchanged');

  assert.deepEqual(result, {
    text: HI_TEXT,
    language: 'hi-IN',
    confidence: 0.97,
    provider: 'sarvam',
    durationSec: result.durationSec,
  });
  assert.ok(Math.abs(result.durationSec! - 8.04) < 0.05);
});

test('Kannada sample: maps language and confidence', async () => {
  const { fetchImpl, calls } = mockSarvam(() =>
    json({ request_id: 'r2', transcript: KN_TEXT, language_code: 'kn-IN', language_probability: 0.91 }),
  );
  const result = await transcribeWithSarvam(fixture('kn.wav'), 'audio/wav', { apiKey: 'k', fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(result.text, KN_TEXT);
  assert.equal(result.language, 'kn-IN');
  assert.equal(result.confidence, 0.91);
});

test('confidence is null when Sarvam omits language_probability', async () => {
  const { fetchImpl } = mockSarvam(() => json({ transcript: 'ನಮಸ್ಕಾರ', language_code: 'kn-IN' }));
  const result = await transcribeWithSarvam(fixture('kn.wav'), 'audio/wav', { apiKey: 'k', fetchImpl });
  assert.equal(result.confidence, null);
});

test('45 s recording is split under the 30 s limit and merged', async () => {
  const replies = [
    { transcript: 'पहला हिस्सा', language_code: 'hi-IN', language_probability: 0.9 },
    { transcript: 'second part', language_code: 'en-IN', language_probability: 0.5 },
  ];
  const { fetchImpl, calls } = mockSarvam((i) => json(replies[i]));
  const result = await transcribeWithSarvam(makeSpeechLikeWav(45), 'audio/wav', { apiKey: 'k', fetchImpl });

  assert.equal(calls.length, 2);
  for (const c of calls) assert.ok(c.file.durationSec! < 30, `chunk ${c.file.durationSec}s`);
  const [d0, d1] = calls.map((c) => c.file.durationSec!);
  assert.equal(result.text, 'पहला हिस्सा second part');
  assert.equal(result.language, 'hi-IN', 'language covering more audio wins');
  const expected = Math.round(((0.9 * d0 + 0.5 * d1) / (d0 + d1)) * 1000) / 1000;
  assert.equal(result.confidence, expected, 'duration-weighted confidence');
});

test('non-WAV audio is forwarded as-is', async () => {
  const webm = Buffer.from('1a45dfa3fake-webm-bytes', 'utf8');
  const { fetchImpl, calls } = mockSarvam(() => json({ transcript: 'ok', language_code: 'hi-IN', language_probability: 0.8 }));
  await transcribeWithSarvam(webm, 'audio/webm;codecs=opus', { apiKey: 'k', fetchImpl });
  assert.equal(calls[0].file.name, 'audio.webm');
  assert.equal(calls[0].file.type, 'audio/webm;codecs=opus');
});

test('rejects audio over 60 s before calling Sarvam', async () => {
  const { fetchImpl, calls } = mockSarvam(() => json({}));
  await assert.rejects(
    transcribeWithSarvam(makeSpeechLikeWav(65), 'audio/wav', { apiKey: 'k', fetchImpl }),
    (e: unknown) => e instanceof SttError && e.status === 413 && e.code === 'audio_too_long',
  );
  assert.equal(calls.length, 0);
});

const errorCases: Array<[number, unknown, number, string]> = [
  [403, { error: { message: 'Invalid API key', code: 'invalid_api_key_error' } }, 502, 'stt_auth'],
  [429, { error: { message: 'Rate limit exceeded', code: 'rate_limit_exceeded_error' } }, 429, 'stt_rate_limited'],
  [400, { error: { message: 'Failed to read the file', code: 'invalid_request_error' } }, 422, 'stt_bad_audio'],
  [503, { error: { message: 'Service Overloaded' } }, 502, 'stt_upstream'],
];
for (const [upstream, body, status, code] of errorCases) {
  test(`maps Sarvam ${upstream} to ${status} ${code}`, async () => {
    const { fetchImpl } = mockSarvam(() => json(body, upstream));
    await assert.rejects(
      transcribeWithSarvam(fixture('hi.wav'), 'audio/wav', { apiKey: 'k', fetchImpl }),
      (e: unknown) => e instanceof SttError && e.status === status && e.code === code,
    );
  });
}

test('network failure maps to 502 stt_unreachable', async () => {
  const fetchImpl = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  await assert.rejects(
    transcribeWithSarvam(fixture('hi.wav'), 'audio/wav', { apiKey: 'k', fetchImpl }),
    (e: unknown) => e instanceof SttError && e.status === 502 && e.code === 'stt_unreachable',
  );
});
