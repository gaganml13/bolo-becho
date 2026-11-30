// Live check against the real Sarvam API using the Hindi and Kannada fixtures.
//   cp .env.example .env   # add SARVAM_API_KEY
//   npm run try-samples
import { readFileSync } from 'node:fs';
import { transcribeWithSarvam, SttError } from '../src/sarvam.ts';

const apiKey = process.env.SARVAM_API_KEY?.trim();
if (!apiKey) {
  console.error('SARVAM_API_KEY is not set (add it to server/.env). Nothing sent.');
  process.exit(1);
}

let failed = false;
for (const [name, expectLang] of [['hi', 'hi-IN'], ['kn', 'kn-IN']] as const) {
  const audio = readFileSync(new URL(`../test/fixtures/${name}.wav`, import.meta.url));
  const reference = readFileSync(new URL(`../test/fixtures/${name}.txt`, import.meta.url), 'utf8').trim();
  try {
    const t0 = performance.now();
    const r = await transcribeWithSarvam(audio, 'audio/wav', {
      apiKey,
      apiUrl: process.env.SARVAM_API_URL || undefined,
      model: process.env.SARVAM_MODEL || undefined,
    });
    const ms = Math.round(performance.now() - t0);
    const langOk = r.language === expectLang;
    if (!langOk) failed = true;
    console.log(`\n[${name}] ${ms} ms  language=${r.language} ${langOk ? '✓' : `✗ (expected ${expectLang})`}  confidence=${r.confidence}`);
    console.log(`  heard:     ${r.text}`);
    console.log(`  reference: ${reference}`);
  } catch (err) {
    failed = true;
    console.error(`\n[${name}] failed:`, err instanceof SttError ? `${err.status} ${err.code} — ${err.message}` : err);
  }
}
process.exit(failed ? 1 : 0);
