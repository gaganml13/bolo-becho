// Accessibility audit: runs axe-core (WCAG 2.1 A + AA: contrast, names/labels, roles, landmarks…)
// on every screen in headless Chrome at phone size, against the built app and a fresh API with demo data.
//
//   npm run build && npm run a11y          (CHROME_PATH=/path/to/chrome if it isn't found)
//
// Exits 1 if any screen has violations.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLIENT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = resolve(CLIENT, '../server');
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const APP_PORT = 4180;
const API_PORT = 8790;
const CHROME =
  process.env.CHROME_PATH ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find(existsSync);
if (!CHROME) throw new Error('Chrome not found; set CHROME_PATH');
if (!existsSync(join(CLIENT, 'dist/index.html'))) throw new Error('Run `npm run build` first');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = [];
const run = (cmd, args, opts) => {
  const p = spawn(cmd, args, { stdio: 'ignore', ...opts });
  procs.push(p);
  return p;
};
const waitHttp = async (url) => {
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await sleep(150);
  }
  throw new Error(`not up: ${url}`);
};

const data = mkdtempSync(join(tmpdir(), 'bb-a11y-'));
let failed = false;
try {
  run(process.execPath, ['src/index.ts'], { cwd: SERVER, env: { ...process.env, PORT: String(API_PORT), DATA_DIR: data, SARVAM_API_KEY: '', ANTHROPIC_API_KEY: '' } });
  run(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(APP_PORT), '--strictPort'], {
    cwd: CLIENT,
    env: { ...process.env, API_URL: `http://localhost:${API_PORT}` },
  });
  await waitHttp(`http://localhost:${API_PORT}/api/health`);
  await waitHttp(`http://localhost:${APP_PORT}/`);
  const base = `http://localhost:${APP_PORT}`;

  // A registered seller with the demo items in their shop, and a public demo listing.
  const reg = await (await fetch(`${base}/api/sellers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Asha', phone: '9876543210', language: 'hi-IN', village: 'Ilkal' }) })).json();
  await fetch(`${base}/api/shop/demo`, { method: 'POST', headers: { authorization: `Bearer ${reg.token}` } });
  const demo = (await (await fetch(`${base}/api/demo`)).json()).listings;
  const seller = JSON.stringify({ ...reg.seller, token: reg.token });

  const pages = [
    ['Welcome', '/', null],
    ['Setup (voice onboarding)', '/setup', null],
    ['Camera', '/camera', seller],
    ['Speak', '/speak', seller],
    ['Preview (sample)', '/preview', seller],
    ['Published (sample)', '/published', seller],
    ['My Shop (no seller: demo shops)', '/shop', null],
    ['My Shop (seller)', '/shop', seller],
    ['Product page (sample)', '/p/12', null],
    ['Product page (demo listing, Kannada)', `/p/${demo[0].id}`, null],
    ['Product page (demo listing, Hindi)', `/p/${demo.at(-1).id}`, null],
  ];

  const port = 9700 + Math.floor(Math.random() * 200);
  run(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', '--hide-scrollbars',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bb-a11y-chrome-'))}`, 'about:blank',
  ]);
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      if (targets.find((t) => t.type === 'page')) break;
    } catch {}
    await sleep(200);
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  // Reduced motion: pulsing/pinging elements would otherwise be measured mid-fade.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url: base });
  await sleep(500);

  for (const [name, route, sellerJson] of pages) {
    await evaluate(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('bb.lang', 'hi'); ${sellerJson ? `localStorage.setItem('bb.seller', ${JSON.stringify(sellerJson)});` : ''}`);
    await send('Page.navigate', { url: base + route });
    await sleep(2500); // fonts, lazy chunk, API data
    // Guard against a vacuous pass: an empty or crashed screen has nothing for axe to flag.
    const content = await evaluate(`({ text: document.getElementById('root')?.innerText.trim().length ?? 0, crashed: !!document.querySelector('[data-testid="error-boundary"]') })`);
    if (content.text < 40 || content.crashed) {
      failed = true;
      console.log(`✗ ${name} (${route}): screen did not render (${content.crashed ? 'error boundary' : `${content.text} chars`})`);
      continue;
    }
    await evaluate(AXE);
    const r = await evaluate(`axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
      .then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: n.failureSummary.split('\\n').slice(1, 3).join(' ').trim(), html: n.html.slice(0, 140) })) })))`);
    if (!r?.length) {
      console.log(`✓ ${name}`);
      continue;
    }
    failed = true;
    console.log(`✗ ${name} (${route})`);
    for (const v of r) {
      console.log(`   ${v.impact}: ${v.id} — ${v.help} (${v.nodes.length})`);
      for (const n of v.nodes.slice(0, 6)) console.log(`      ${n.target}\n        ${n.summary}\n        ${n.html}`);
    }
  }
  ws.close();
} finally {
  for (const p of procs) p.kill();
  await sleep(300);
  rmSync(data, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
