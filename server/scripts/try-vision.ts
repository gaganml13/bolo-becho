// Live check of /api/vision's Claude call on your own photos (one request per photo).
//   add ANTHROPIC_API_KEY to server/.env, then: npm run try-vision -- path/to/photo.jpg [more.jpg …]
// Send photos the way the app does: JPEG ≤ 1 MB.
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import { analysePhoto, sniffImageType } from '../src/vision/index.ts';

const files = process.argv.slice(2);
if (!process.env.ANTHROPIC_API_KEY?.trim()) {
  console.error('ANTHROPIC_API_KEY is not set (add it to server/.env). Nothing sent.');
  process.exit(1);
}
if (!files.length) {
  console.error('usage: npm run try-vision -- photo.jpg [more.jpg …]');
  process.exit(1);
}

const llm = new Anthropic();
let failed = false;
for (const file of files) {
  const bytes = readFileSync(file);
  const type = sniffImageType(bytes);
  if (!type || bytes.length > 1_536_000) {
    console.log(`${file}: skipped (${type ? 'over 1.5 MB' : 'not JPEG/PNG/WebP'})`);
    failed = true;
    continue;
  }
  const t0 = performance.now();
  try {
    const { result, model } = await analysePhoto(llm, bytes, type);
    console.log(`${file} (${model}, ${Math.round(performance.now() - t0)} ms):`, result);
  } catch (err) {
    console.log(`${file}: failed — ${err instanceof Error ? err.message : String(err)}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
