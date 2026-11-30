import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// xfwd: the API builds absolute links (ONDC image URLs) from X-Forwarded-Host.
const api = { '/api': { target: process.env.API_URL ?? 'http://localhost:8787', changeOrigin: true, xfwd: true } };

/** Must match the stylesheets in index.html; the service worker caches them (and their font files) at install. */
const FONT_CSS = [
  'https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;500;600;700&family=Noto+Sans+Kannada:wght@400;500;600;700&display=swap',
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24..48,100..700,0..1,-50..200&display=block',
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

/**
 * Writes dist/sw.js from sw-template.js with the list of every built file (hashed JS/CSS, index.html,
 * manifest, icons, public images) and a version derived from their contents, so each deploy
 * gets a fresh shell cache and old ones are dropped.
 */
function serviceWorker(): Plugin {
  return {
    name: 'bolo-becho-sw',
    apply: 'build',
    writeBundle(options) {
      const dist = options.dir!;
      const files = walk(dist)
        .map((f) => '/' + relative(dist, f).split('\\').join('/'))
        .filter((f) => f !== '/sw.js' && !f.endsWith('.map'))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
      const version = hash.digest('hex').slice(0, 12);
      const sw = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8')
        .replace("'__VERSION__'", JSON.stringify(version))
        .replace('__PRECACHE__', JSON.stringify(files, null, 2))
        .replace('__FONT_CSS__', JSON.stringify(FONT_CSS));
      writeFileSync(join(dist, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { port: 5173, host: true, proxy: api },
  preview: { proxy: api },
});
