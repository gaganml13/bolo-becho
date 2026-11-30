import { test } from 'vitest';
import assert from 'node:assert/strict';
import { parseWav, splitWav } from '../src/wav.ts';
import { fixture, makeSpeechLikeWav } from './helpers.ts';

test('parses the Hindi and Kannada fixtures', () => {
  for (const [name, approx] of [['hi.wav', 8.04], ['kn.wav', 5.9]] as const) {
    const info = parseWav(fixture(name));
    assert.ok(info, name);
    assert.equal(info.sampleRate, 16000);
    assert.equal(info.channels, 1);
    assert.equal(info.bitsPerSample, 16);
    assert.ok(Math.abs(info.durationSec - approx) < 0.05, `${name}: ${info.durationSec}`);
  }
});

test('rejects non-WAV input', () => {
  assert.equal(parseWav(Buffer.from('not a wav file at all, just some text padding.....')), null);
});

test('short audio is not split', () => {
  const buf = fixture('hi.wav');
  const chunks = splitWav(buf, parseWav(buf)!, 29);
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].wav, buf);
});

test('60 s audio splits into <=29 s chunks at quiet points, preserving total length', () => {
  const buf = makeSpeechLikeWav(60);
  const info = parseWav(buf)!;
  const chunks = splitWav(buf, info, 29);
  assert.equal(chunks.length, 3);
  let total = 0;
  for (const c of chunks) {
    const ci = parseWav(c.wav)!;
    assert.ok(ci.durationSec <= 29, `chunk ${ci.durationSec}s`);
    total += ci.durationSec;
  }
  assert.ok(Math.abs(total - 60) < 0.01, `total ${total}`);
  // Synthetic audio is silent for t mod 2 in [1.5, 2): first cut should land there.
  const cut = chunks[0].durationSec % 2;
  assert.ok(cut >= 1.5 && cut <= 2, `cut at ${chunks[0].durationSec}s is not in a silent gap`);
});
