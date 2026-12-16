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
  } catch (e) {
    res.writeHead(404).end('no');
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(base);
await page.waitForFunction(() => window.__piano && window.__piano.state);
await page.waitForTimeout(600);

const metrics = await page.evaluate(() => {
  const white = document.querySelectorAll('.key.white');
  const black = document.querySelectorAll('.key.black');
  const r = white[0].getBoundingClientRect();
  const b = black[0].getBoundingClientRect();
  return { whites: white.length, blacks: black.length, whiteW: +r.width.toFixed(1), whiteH: +r.height.toFixed(1), blackW: +b.width.toFixed(1), range: document.getElementById('range').textContent };
});
console.log('keys', JSON.stringify(metrics));

await page.screenshot({ path: '/downloads/keys-01-layout.png' });

await page.evaluate(() => {
  const start = 48;
  [start, start + 4, start + 7].forEach((midi, i) => {
    const el = document.querySelector(`.key[data-midi="${midi}"]`);
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 21 + i, pointerType: 'touch', isPrimary: i === 0, clientX: r.x + r.width / 2, clientY: r.y + r.height * 0.75 }));
  });
});
await page.waitForTimeout(700);
console.log('voices', await page.evaluate(() => (window.__piano.state.piano ? window.__piano.state.piano.voices.size : -1)));
await page.screenshot({ path: '/downloads/keys-02-chord.png' });
await page.evaluate(() => {
  [48, 52, 55].forEach((midi, i) => {
    const el = document.querySelector(`.key[data-midi="${midi}"]`);
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 21 + i, pointerType: 'touch' }));
  });
});

// chord pressed: one tap, a full chord
await page.evaluate(() => {
  const el = document.querySelectorAll('.chord')[0];
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: r.x + r.width / 2, clientY: r.y + r.height * 0.6 }));
});
await page.waitForTimeout(600);
console.log('voices after chord', await page.evaluate(() => (window.__piano.state.piano ? window.__piano.state.piano.voices.size : -1)));
await page.screenshot({ path: '/downloads/keys-06-chord-press.png' });
await page.evaluate(() => {
  const el = document.querySelectorAll('.chord')[0];
  el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 31, pointerType: 'touch' }));
});
await page.waitForTimeout(400);

await page.click('#key-pick');
await page.waitForTimeout(250);
await page.screenshot({ path: '/downloads/keys-07-key-picker.png' });
await page.click('#picker-options .picker-row button:nth-child(10)');
await page.waitForTimeout(400);
console.log('chords in A', JSON.stringify(await page.evaluate(() => window.__piano.chordSet().map(c => c.name))));
await page.screenshot({ path: '/downloads/keys-08-key-a.png' });

await page.click('#controls-toggle');
await page.waitForTimeout(300);
await page.screenshot({ path: '/downloads/keys-03-controls.png' });
await page.click('#sheet-close');
await page.waitForTimeout(200);

await page.click('#oct-up');
await page.waitForTimeout(400);
console.log('range after octave up', await page.textContent('#range'));
await page.screenshot({ path: '/downloads/keys-04-octave.png' });

await page.click('.inst button[data-id="dark"]');
await page.waitForTimeout(900);
await page.screenshot({ path: '/downloads/keys-05-dark.png' });
await page.click('#key-pick');
await page.waitForTimeout(200);
await page.click('#picker-options .picker-row button:nth-child(1)');
await page.waitForTimeout(300);
await page.click('.inst button[data-id="grand"]');
await page.waitForTimeout(700);
await page.locator('.inst').screenshot({ path: '/downloads/keys-09-switcher.png' });
await page.screenshot({ path: '/downloads/keys-10-all-six.png' });
await page.click('.inst button[data-id="bass"]');
await page.waitForTimeout(900);
await page.screenshot({ path: '/downloads/keys-11-bass.png' });
await page.click('.inst button[data-id="acoustic"]');
await page.waitForTimeout(900);
await page.screenshot({ path: '/downloads/keys-12-acoustic.png' });
console.log('errors', errors.slice(0, 5));
await browser.close();
server.close();
