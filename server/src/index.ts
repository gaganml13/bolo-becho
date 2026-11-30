import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createApp } from './app.ts';
import { seedDemo } from './shop/seed.ts';
import { Store } from './shop/store.ts';

const store = new Store(resolve(process.env.DATA_DIR || 'data'));
if (process.env.SEED_DEMO !== '0') {
  const { created } = seedDemo(store, fileURLToPath(new URL('../seed', import.meta.url)));
  if (created) console.log(`[store] seeded ${created} demo listings`);
}

const port = Number(process.env.PORT ?? 8787);
const apiKey = process.env.SARVAM_API_KEY?.trim() || undefined;

const app = createApp({
  sarvamApiKey: apiKey,
  sarvamApiUrl: process.env.SARVAM_API_URL || undefined,
  sarvamModel: process.env.SARVAM_MODEL || undefined,
  anthropicApiKey: process.env.ANTHROPIC_API_KEY?.trim() || undefined,
  extractModel: process.env.EXTRACT_MODEL || undefined,
  visionModel: process.env.VISION_MODEL || undefined,
  store,
  publicBaseUrl: process.env.PUBLIC_BASE_URL || undefined,
  staticDir: process.env.STATIC_DIR || undefined,
});

app.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port}`);
  console.log(`[store] SQLite + photos in ${resolve(process.env.DATA_DIR || 'data')}`);
  console.log(
    apiKey
      ? '[stt] provider: Sarvam (auto language detect, codemix)'
      : '[stt] provider: none — SARVAM_API_KEY not set, clients will use browser SpeechRecognition',
  );
  console.log(
    process.env.ANTHROPIC_API_KEY?.trim()
      ? `[extract] Claude (${process.env.EXTRACT_MODEL || 'claude-opus-5-5'}) with rule-based fallback`
      : '[extract] rule-based only — ANTHROPIC_API_KEY not set',
  );
  console.log(
    process.env.ANTHROPIC_API_KEY?.trim()
      ? `[vision] Claude (${process.env.VISION_MODEL || 'claude-opus-5-5'})`
      : '[vision] off — ANTHROPIC_API_KEY not set, clients skip photo analysis',
  );
});
