import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('../build/', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.ogg': 'audio/ogg', '.json': 'application/json', '.css': 'text/css', '.js': 'text/javascript' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(join(ROOT, decodeURIComponent(req.url.split('?')[0])));
    const info = await stat(path);
    if (info.isDirectory()) throw new Error('dir');
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(path));
  } catch (e) {
    res.writeHead(404).end('no');
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base);
await page.waitForFunction(() => window.__piano && window.__piano.state);
const version = await page.evaluate(() => window.__piano.version);
console.log('version', version);

const notes = [{ midi: 60, vel: 0.7, at: 0.05, hold: 1.2 }, { midi: 64, vel: 0.5, at: 0.3, hold: 0.8 }, { midi: 67, vel: 0.9, at: 0.6, hold: 0.6 }];
const render = opts => page.evaluate(o => window.__piano.renderOffline(o), { notes, seconds: 3, ...opts });
const fmt = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(4) : v]));

const base_ = await render({});
console.log('grand base', fmt(base_));
const bright = await render({ settings: { tone: 1, body: 0.5 } });
const dark = await render({ settings: { tone: 0.05, body: 0.5 } });
console.log('tone bright/dark centroid', fmt(bright).centroid, fmt(dark).centroid);
const fat = await render({ settings: { body: 1 } });
const thin = await render({ settings: { body: 0 } });
console.log('body 1/0 centroid', fmt(fat).centroid, fmt(thin).centroid);
const roomy = await render({ settings: { room: 0.95, roomSize: 0.9 } });
const dry = await render({ settings: { room: 0 } });
console.log('room tail', fmt(roomy).tailRms, 'dry tail', fmt(dry).tailRms);
const loud = await render({ settings: { volume: 0.95 } });
const quiet = await render({ settings: { volume: 0.45 } });
console.log('volume rms', fmt(loud).rms, fmt(quiet).rms);
const softCurve = await render({ settings: { touch: 0 } });
const hardCurve = await render({ settings: { touch: 1 } });
console.log('touch rms soft/hard', fmt(softCurve).rms, fmt(hardCurve).rms);
const chordCheck = await page.evaluate(() => {
  const major = window.__piano.chordSet().map(c => c.name + ':' + c.midis.join('/'));
  window.__piano.state.key = 9;
  const aMajor = window.__piano.chordSet().map(c => c.name);
  window.__piano.state.mode = 'minor';
  const aMinor = window.__piano.chordSet().map(c => c.name);
  window.__piano.state.key = 0;
  window.__piano.state.mode = 'major';
  return { major, aMajor, aMinor };
});
console.log('chords', JSON.stringify(chordCheck));
const chordVoicing = await page.evaluate(() => {
  const pads = document.querySelectorAll('.chord');
  return Array.from(pads).map(p => p.dataset.chord);
});
console.log('rendered chord buttons', JSON.stringify(chordVoicing));
const bass = await render({ instrument: 'bass' });
const bassgtr = await render({ instrument: 'bassgtr' });
const acoustic = await render({ instrument: 'acoustic' });
console.log('bass', fmt(bass), 'bassgtr', fmt(bassgtr), 'acoustic', fmt(acoustic));
const velTone = await page.evaluate(async () => {
  const soft = await window.__piano.renderOffline({ instrument: 'acoustic', notes: [{ midi: 55, vel: 0.2, at: 0.05, hold: 1 }], seconds: 2 });
  const hard = await window.__piano.renderOffline({ instrument: 'acoustic', notes: [{ midi: 55, vel: 0.95, at: 0.05, hold: 1 }], seconds: 2 });
  return { softC: +soft.centroid.toFixed(0), hardC: +hard.centroid.toFixed(0), softR: +soft.rms.toFixed(3), hardR: +hard.rms.toFixed(3) };
});
console.log('acoustic velocity tone', JSON.stringify(velTone));
const darkInst = await render({ instrument: 'dark' });
const rhodes = await render({ instrument: 'rhodes' });
console.log('dark piano', fmt(darkInst), 'rhodes', fmt(rhodes));

// live play + record + save
await page.click('#rec');
for (const m of [48, 52, 55, 60]) {
  const el = await page.$(`.key[data-midi="${m}"]`);
  const box = await el.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.7);
  await page.mouse.down();
  await page.waitForTimeout(220);
  await page.mouse.up();
  await page.waitForTimeout(120);
}
await page.waitForTimeout(300);
await page.click('#rec');
await page.waitForTimeout(500);
const saveEnabled = await page.evaluate(() => !document.getElementById('save').disabled);
const clock = await page.textContent('#clock');
const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#save')]);
const wavPath = '/tmp/piano-test.wav';
await download.saveAs(wavPath);
const wavInfo = await stat(wavPath);
const head = (await readFile(wavPath)).subarray(0, 44);
console.log('record clock', clock, 'save enabled', saveEnabled, 'wav bytes', wavInfo.size,
  'header', head.subarray(0, 4).toString(), head.subarray(8, 12).toString(),
  'channels', head.readUInt16LE(22), 'rate', head.readUInt32LE(24), 'bits', head.readUInt16LE(34));

await page.screenshot({ path: '/downloads/piano-shot-overall.png' });
console.log('errors', errors.slice(0, 8));
await browser.close();
server.close();
