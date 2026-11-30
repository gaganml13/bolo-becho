import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createApp } from '../src/app.ts';

it('serves the built client with an SPA fallback, and JSON 404s under /api', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bb-static-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Bolo Becho</title>');
  writeFileSync(join(dir, 'app.js'), 'console.log(1)');
  const server = createApp({ staticDir: dir }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const page = await fetch(`${base}/p/k3x9AbCdEf`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<title>Bolo Becho</title>');
    expect(await (await fetch(`${base}/app.js`)).text()).toBe('console.log(1)');
    const api = await fetch(`${base}/api/nope`);
    expect(api.status).toBe(404);
    expect(await api.json()).toMatchObject({ error: 'not_found' });
  } finally {
    await new Promise((r) => server.close(r));
    rmSync(dir, { recursive: true, force: true });
  }
});
