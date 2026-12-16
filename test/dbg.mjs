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
const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
page.on('pageerror', e => console.log('PAGEERROR', String(e)));
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto(base);
await page.waitForFunction(() => window.__piano && window.__piano.state);
console.log('status0', await page.textContent('#status'));
await page.click('#rec');
await page.waitForTimeout(300);
console.log('after rec', await page.textContent('#status'), '| clock', await page.textContent('#clock'), '| label', await page.textContent('#rec-label'));
const box = await page.locator('.key[data-midi="60"]').boundingBox();
console.log('box', JSON.stringify(box));
await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.7);
await page.mouse.down();
await page.waitForTimeout(300);
console.log('voices', await page.evaluate(() => (window.__piano.state.piano ? window.__piano.state.piano.voices.size : -1)), '| keys on', await page.evaluate(() => document.querySelectorAll('.key.on').length));
await page.mouse.up();
await page.waitForTimeout(300);
await page.click('#rec');
await page.waitForTimeout(600);
console.log('chunks', await page.evaluate(() => window.__piano.state.chunks.length), '| saveDisabled', await page.evaluate(() => document.getElementById('save').disabled), '| status', await page.textContent('#status'), '| clock', await page.textContent('#clock'));
await browser.close();
server.close();
