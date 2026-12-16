import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('../build/', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.ogg': 'audio/ogg', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(join(ROOT, decodeURIComponent(req.url.split('?')[0])));
    if ((await stat(path)).isDirectory()) throw new Error('dir');
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(path));
  } catch (e) { res.writeHead(404).end('no'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(base);
await page.waitForFunction(() => window.__piano && window.__piano.state);

// every key in the bank must exist and decode; eight keys across the range must sound
const packCheck = await page.evaluate(async () => {
  const out = { grand: [], rhodes: [] };
  for (const name of ['grand', 'rhodes']) {
    const pack = await (await fetch(`packs/${name}/manifest.json`)).json();
    let missing = 0, decoded = 0;
    const ctx = new OfflineAudioContext(1, 128, 44100);
    for (const root of pack.roots) {
      for (let i = 1; i <= root.layers; i++) {
        const res = await fetch(`packs/${name}/${root.midi}-${i}.ogg`);
        if (!res.ok) { missing++; continue; }
        try { const b = await ctx.decodeAudioData(await res.arrayBuffer()); if (b.duration > 0.4) decoded++; } catch (e) { missing++; }
      }
    }
    out[name] = { roots: pack.roots.length, layers: pack.layers, missing, decoded };
  }
  return out;
});
console.log('packs', JSON.stringify(packCheck));

const sweep = [];
for (const midi of [21, 33, 45, 57, 69, 81, 93, 105]) {
  const r = await page.evaluate(m => window.__piano.renderOffline({ notes: [{ midi: m, vel: 0.65, at: 0.05, hold: 1.0 }], seconds: 1.6 }), midi);
  sweep.push([midi, +r.rms.toFixed(4), +r.peak.toFixed(3)]);
}
console.log('key sweep (midi, rms, peak)', JSON.stringify(sweep));

await page.screenshot({ path: '/downloads/piano-01-overall.png' });
await page.locator('.inst').screenshot({ path: '/downloads/piano-02-instruments.png' });
for (const key of ['volume', 'tone', 'body', 'room', 'roomSize', 'touch']) {
  await page.locator(`.row[data-control="${key}"]`).screenshot({ path: `/downloads/piano-control-${key}.png` });
}
// press a chord so the keyboard shot shows real key states
for (const m of [60, 64, 67]) {
  const box = await page.locator(`.key[data-midi="${m}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.7);
  await page.mouse.down();
}
await page.waitForTimeout(150);
await page.locator('.keys-wrap').screenshot({ path: '/downloads/piano-03-keys.png' });
await page.mouse.up();
await page.click('#rec');
await page.waitForTimeout(600);
await page.locator('.transport').screenshot({ path: '/downloads/piano-04-record.png' });
await page.click('#rec');
await page.waitForTimeout(400);
await page.locator('.transport').screenshot({ path: '/downloads/piano-04-record-ready.png' });
await page.click('.inst button[data-id="rhodes"]');
await page.waitForTimeout(1200);
await page.screenshot({ path: '/downloads/piano-05-rhodes.png' });
await page.click('.inst button[data-id="dark"]');
await page.waitForTimeout(1200);
await page.screenshot({ path: '/downloads/piano-06-dark.png' });
console.log('errors', errors.slice(0, 5));
await browser.close();
server.close();
