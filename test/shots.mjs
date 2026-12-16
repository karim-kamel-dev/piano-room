import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = '/workspace/piano/build/';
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
console.log('pads', JSON.stringify(await page.evaluate(() => window.__piano.padNotes().map(p => p.midi))));
await page.screenshot({ path: '/downloads/pads-01-layout.png' });

// warm-up press so the first chord is not waiting on the audio graph
{
  const b = await page.locator('.pad[data-midi="60"]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(900);
}

// a real three-finger chord: synthetic pointer events with distinct pointer ids
await page.evaluate(() => {
  const pads = document.getElementById('pads');
  const targets = [60, 64, 67];
  targets.forEach((midi, i) => {
    const el = document.querySelector(`.pad[data-midi="${midi}"]`);
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, pointerId: 11 + i, pointerType: 'touch', isPrimary: i === 0, clientX: r.x + r.width / 2, clientY: r.y + r.height * 0.7 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
  });
});
await page.waitForTimeout(250);
console.log('voices in chord', await page.evaluate(() => window.__piano.state.piano ? window.__piano.state.piano.voices.size : -1));
await page.screenshot({ path: '/downloads/pads-02-chord.png' });
await page.evaluate(() => {
  const pads = document.getElementById('pads');
  [60, 64, 67].forEach((midi, i) => {
    const el = document.querySelector(`.pad[data-midi="${midi}"]`);
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 11 + i, pointerType: 'touch' }));
  });
});

await page.click('#scale-pick');
await page.waitForTimeout(200);
await page.screenshot({ path: '/downloads/pads-03-scale.png' });
await page.click('.picker-grid button:nth-child(2)');
await page.waitForTimeout(300);
console.log('minor pads', JSON.stringify(await page.evaluate(() => window.__piano.padNotes().map(p => p.midi))));
await page.screenshot({ path: '/downloads/pads-04-minor.png' });

await page.click('#controls-toggle');
await page.waitForTimeout(300);
await page.screenshot({ path: '/downloads/pads-05-controls.png' });
await page.click('#sheet-close');

await page.click('.inst button[data-id="dark"]');
await page.waitForTimeout(900);
await page.screenshot({ path: '/downloads/pads-06-dark.png' });
console.log('errors', errors.slice(0, 5));
await browser.close();
server.close();
