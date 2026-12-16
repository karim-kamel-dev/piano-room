import { Bank, Piano, noteName, clamp } from './engine.js';

const VERSION = '0.5.0';
const STORE = 'piano.settings.v3';
const REC_MAX = 180; // seconds
const RANGE = 13; // one octave, C to C

// The chords that carry a song you sing over: the tonic, the two minor steps before the
// dominant, the dominant, the relative minor, and the second. Everything else is noise here.
const CHORDS_MAJOR = [
  { degree: 0, quality: 'maj', label: '١' },
  { degree: 2, quality: 'min', label: '٢' },
  { degree: 4, quality: 'min', label: '٣' },
  { degree: 5, quality: 'maj', label: '٤' },
  { degree: 7, quality: 'maj', label: '٥' },
  { degree: 9, quality: 'min', label: '٦' },
];
const CHORDS_MINOR = [
  { degree: 0, quality: 'min', label: '١' },
  { degree: 3, quality: 'maj', label: '٣' },
  { degree: 5, quality: 'min', label: '٤' },
  { degree: 7, quality: 'min', label: '٥' },
  { degree: 8, quality: 'maj', label: '٦' },
  { degree: 10, quality: 'maj', label: '٧' },
];
const MODES = [
  { id: 'major', label: 'ماژور' },
  { id: 'minor', label: 'ماينور' },
];

const INSTRUMENTS = [
  {
    id: 'grand',
    label: 'جراند',
    pack: 'grand',
    preset: { gain: 1, attack: 0.004, release: 0.3, lp: 20000 },
    defaults: { volume: 0.8, tone: 0.62, body: 0.5, room: 0.26, roomSize: 0.35, touch: 0.5 },
  },
  {
    id: 'dark',
    label: 'دارك',
    pack: 'grand',
    preset: { gain: 1.16, attack: 0.03, release: 0.62, lp: 2400 },
    defaults: { volume: 0.8, tone: 0.2, body: 0.66, room: 0.5, roomSize: 0.6, touch: 0.56 },
  },
  {
    id: 'rhodes',
    label: 'إلكتريك',
    pack: 'rhodes',
    preset: { gain: 1.02, attack: 0.006, release: 0.45, lp: 11000 },
    defaults: { volume: 0.8, tone: 0.45, body: 0.6, room: 0.34, roomSize: 0.4, touch: 0.5 },
  },
  {
    id: 'bass',
    label: 'باس',
    pack: 'bass',
    preset: { gain: 1.1, attack: 0.008, release: 0.35, lp: 4200, velocityTone: { lo: 450, hi: 3200 } },
    defaults: { volume: 0.82, tone: 0.5, body: 0.62, room: 0.2, roomSize: 0.3, touch: 0.5 },
    chord: 'bass',
    octave: -1,
  },
  {
    id: 'bassgtr',
    label: 'جيتار بيس',
    pack: 'bassgtr',
    preset: { gain: 1.05, attack: 0.005, release: 0.3, lp: 5200, velocityTone: { lo: 650, hi: 4800 } },
    defaults: { volume: 0.8, tone: 0.55, body: 0.55, room: 0.22, roomSize: 0.32, touch: 0.5 },
    chord: 'bass',
    octave: -1,
  },
  {
    id: 'acoustic',
    label: 'جيتار أكوستيك',
    pack: 'acoustic',
    preset: { gain: 1.0, attack: 0.004, release: 0.5, lp: 9000, velocityTone: { lo: 1100, hi: 8000 } },
    defaults: { volume: 0.8, tone: 0.6, body: 0.5, room: 0.32, roomSize: 0.4, touch: 0.5 },
    chord: 'strum',
  },
];

const CONTROLS = [
  { key: 'volume', label: 'الصوت' },
  { key: 'tone', label: 'النبرة — غامق ↔ فاتح' },
  { key: 'body', label: 'الجسم — دفا الصوت' },
  { key: 'room', label: 'المساحة — ريفيرب' },
  { key: 'roomSize', label: 'حجم المساحة' },
  { key: 'touch', label: 'حساسية اللمس' },
];

const TEXT = {
  loading: 'بجهّز الأصوات…',
  ready: 'جاهز. العزف من غير نت.',
  tapStart: 'المس أي مفتاح تبدأ.',
  recording: 'بسجّل اللي بتعزفه…',
  stopped: 'التسجيل جاهز. دوس احفظ WAV.',
  saving: 'بحفظ ملف WAV…',
  saved: 'ملف WAV اتحفظ في التنزيلات.',
  download: 'تنزيل WAV بدأ.',
  saveError: 'ملف WAV متحفظش. اتأكد من المساحة وجرب تاني.',
  tooLong: 'التسجيل وقف عند ٣ دقايق.',
  empty: 'مفيش تسجيل لسه.',
  unsupported: 'المتصفح مش بيدعم محرك الصوت ده.',
};

const $ = id => document.getElementById(id);
const state = {
  instrument: 'grand',
  octaves: {},
  key: 0,
  mode: 'major',
  settings: {},
  sustain: false,
  chunks: [],
  recording: false,
  recordingStarted: 0,
  ctx: null,
  bank: null,
  piano: null,
  packs: new Map(),
  busy: false,
};

// ---------- settings ----------
function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  } catch (e) {
    saved = {};
  }
  for (const inst of INSTRUMENTS) state.settings[inst.id] = { ...inst.defaults, ...(saved[inst.id] || {}) };
  if (INSTRUMENTS.some(i => i.id === saved.instrument)) state.instrument = saved.instrument;
  if (saved.octaves && typeof saved.octaves === 'object') {
    for (const [id, v] of Object.entries(saved.octaves)) if (typeof v === 'number') state.octaves[id] = clamp(v, -2, 2);
  }
  if (typeof saved.key === 'number') state.key = clamp(saved.key, 0, 11);
  if (MODES.some(m => m.id === saved.mode)) state.mode = saved.mode;
}
function persist() {
  try {
    localStorage.setItem(
      STORE,
      JSON.stringify({ ...state.settings, instrument: state.instrument, octaves: state.octaves, key: state.key, mode: state.mode })
    );
  } catch (e) {}
}
const current = () => INSTRUMENTS.find(i => i.id === state.instrument);

// ---------- status ----------
let statusTimer = 0;
function status(text, warn) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('warn', !!warn);
  clearTimeout(statusTimer);
  if (text !== TEXT.ready) statusTimer = setTimeout(() => status(TEXT.ready), 4200);
}

// ---------- audio ----------
async function ensureAudio() {
  if (state.ctx) {
    if (state.ctx.state === 'suspended') await state.ctx.resume();
    return state.ctx;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error('no webaudio');
  const ctx = new Ctx({ latencyHint: 'interactive' });
  state.ctx = ctx;
  state.bank = new Bank(ctx);
  if (ctx.audioWorklet) {
    const url = URL.createObjectURL(new Blob([RECORDER], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    state.recorder = new AudioWorkletNode(ctx, 'piano-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    state.recorder.port.onmessage = onRecorderMessage;
    state.recorder.connect(ctx.destination);
  }
  return ctx;
}

async function loadPack(name) {
  if (state.packs.has(name)) return state.packs.get(name);
  const res = await fetch(`packs/${name}/manifest.json`);
  if (!res.ok) throw new Error(`pack ${name} ${res.status}`);
  const pack = await res.json();
  pack.roots.sort((a, b) => a.midi - b.midi);
  state.packs.set(name, pack);
  return pack;
}

async function buildPiano() {
  const ctx = await ensureAudio();
  const inst = current();
  const pack = await loadPack(inst.pack);
  const settings = state.settings[inst.id];
  if (state.piano) state.piano.limiter.disconnect();
  const piano = new Piano(ctx, { pack, preset: inst.preset, settings, bank: state.bank });
  if (state.recorder) piano.limiter.connect(state.recorder);
  state.piano = piano;
  piano.setSustain(state.sustain);
  return piano;
}

// Warm the samples the visible keys will reach for: the middle layers of those notes.
function prefetchKeys() {
  const inst = current();
  const pack = state.packs.get(inst.pack);
  if (!pack || !state.bank) return;
  const lo = startMidi() - 2;
  const hi = startMidi() + RANGE + 2;
  const roots = pack.roots.filter(r => r.midi >= lo && r.midi <= hi);
  const mid = Math.floor(pack.layers / 2) - 1;
  state.bank.prefetch(inst.pack, roots, [Math.max(0, mid), Math.min(pack.layers - 1, mid + 1)]);
}

async function selectInstrument(id, { silent } = {}) {
  if (state.busy) return;
  const inst = INSTRUMENTS.find(i => i.id === id);
  if (!inst) return;
  state.instrument = id;
  persist();
  renderInstruments();
  renderControls();
  renderKeys();
  renderChords();
  if (!state.ctx && silent) return;
  state.busy = true;
  status(TEXT.loading);
  try {
    await buildPiano();
    prefetchKeys();
    if (!silent) status(TEXT.ready);
  } catch (e) {
    status('الصوت مش راضي يفتح. جرب تاني.', true);
  } finally {
    state.busy = false;
  }
}

// ---------- chords ----------
// A chord button plays a full triad plus the octave of its root, strummed a few milliseconds apart
// so it sounds played rather than switched on. The set follows the selected key and mode.
const chordHeld = new Map();

function chordSet() {
  const table = state.mode === 'minor' ? CHORDS_MINOR : CHORDS_MAJOR;
  const base = 12 * (4 + octaveNow()) + state.key;
  return table.map(c => {
    const root = base + c.degree;
    const third = root + (c.quality === 'min' ? 3 : 4);
    const fifth = root + 7;
    const name = noteName(root).replace(/\d+$/, '') + (c.quality === 'min' ? 'm' : '');
    const voicing = current().chord === 'bass'
      ? [root - 12, root, fifth, root + 12]
      : [root, third, fifth, root + 12];
    return { name, label: c.label, midis: voicing.filter(m => m >= 21 && m <= 108) };
  });
}

function renderChords() {
  const host = $('chords');
  host.innerHTML = '';
  for (const chord of chordSet()) {
    const b = document.createElement('div');
    b.className = 'chord';
    b.dataset.chord = chord.name;
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', chord.name);
    b.dataset.midis = chord.midis.join(',');
    b.innerHTML = `<span class="sym">${chord.name}</span><span class="deg">${chord.label}</span>`;
    host.append(b);
  }
  $('key-label').textContent = `${noteName(12 * 4 + state.key).replace(/\d+$/, '')} ${MODES.find(m => m.id === state.mode).label}`;
}

async function playChord(el, y) {
  const midis = (el.dataset.midis || '').split(',').map(Number).filter(Boolean);
  if (!midis.length) return;
  el.classList.add('on');
  const vel = velocityFor(el, y);
  await ensureAudio();
  if (!state.piano) await selectInstrument(state.instrument, { silent: true });
  if (!state.piano) return;
  const now = state.ctx.currentTime + 0.01;
  const gap = current().chord === 'strum' ? 0.035 : 0.016;
  for (let i = 0; i < midis.length; i++) state.piano.noteOn(midis[i], vel, now + i * gap);
  chordHeld.set(el, midis);
}

function stopChord(el) {
  el.classList.remove('on');
  const midis = chordHeld.get(el);
  chordHeld.delete(el);
  if (!midis || !state.piano) return;
  for (const m of midis) state.piano.noteOff(m);
}

function bindChords() {
  const host = $('chords');
  host.addEventListener('pointerdown', e => {
    const el = e.target.closest('.chord');
    if (!el) return;
    e.preventDefault();
    try { el.setPointerCapture?.(e.pointerId); } catch (err) {}
    playChord(el, e.clientY);
  });
  const up = e => {
    const el = e.target.closest('.chord');
    if (el) stopChord(el);
  };
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
  host.addEventListener('pointerleave', up);
}

function openKeyPicker() {
  const host = $('picker-options');
  host.innerHTML = '';
  const keys = document.createElement('div');
  keys.className = 'picker-row';
  for (let k = 0; k < 12; k++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = noteName(12 * 4 + k).replace(/\d+$/, '');
    b.setAttribute('aria-selected', String(k === state.key));
    b.addEventListener('click', () => {
      state.key = k;
      persist();
      renderChords();
      $('picker').hidden = true;
    });
    keys.append(b);
  }
  const modes = document.createElement('div');
  modes.className = 'picker-row modes';
  for (const m of MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = m.label;
    b.setAttribute('aria-selected', String(m.id === state.mode));
    b.addEventListener('click', () => {
      state.mode = m.id;
      persist();
      renderChords();
      $('picker').hidden = true;
    });
    modes.append(b);
  }
  host.append(keys, modes);
  $('picker').hidden = false;
}

// ---------- keyboard ----------
// One octave on screen: eight white keys, wide enough for a fingertip. Octave shift moves the range.
const octaveNow = () => (state.octaves[state.instrument] ?? current().octave ?? 0);
const startMidi = () => 48 + octaveNow() * 12;

function renderKeys() {
  const host = $('keys');
  const start = startMidi();
  const whites = [];
  const blacks = [];
  for (let i = 0; i < RANGE; i++) {
    const midi = start + i;
    const n = ((midi % 12) + 12) % 12;
    (n === 1 || n === 3 || n === 6 || n === 8 || n === 10 ? blacks : whites).push({ midi, i });
  }
  const w = 100 / whites.length;
  host.innerHTML = '';
  whites.forEach((k, idx) => {
    const el = document.createElement('div');
    el.className = 'key white';
    el.dataset.midi = String(k.midi);
    el.style.left = `${idx * w}%`;
    el.style.width = `${w}%`;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = noteName(k.midi);
    el.append(tag);
    host.append(el);
  });
  for (const k of blacks) {
    const before = whites.filter(x => x.midi < k.midi).length;
    const el = document.createElement('div');
    el.className = 'key black';
    el.dataset.midi = String(k.midi);
    el.style.left = `${before * w - w * 0.3}%`;
    el.style.width = `${w * 0.6}%`;
    host.append(el);
  }
  $('range').textContent = `${noteName(start)} – ${noteName(start + RANGE - 1)}`;
  prefetchKeys();
}

const pointers = new Map();
const earlyRelease = new Set();

function keyAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return el && el.closest ? el.closest('.key') : null;
}

function velocityFor(el, y) {
  const rect = el.getBoundingClientRect();
  const rel = clamp((y - rect.top) / rect.height, 0, 1);
  // Top of a key is the softest strike, the bottom edge the hardest.
  return clamp(0.22 + 0.78 * rel ** 0.85, 0.15, 1);
}

// The first touch may have to open the audio graph, which takes a moment; a tap that ends before
// that must still not leave a note ringing.
async function startNote(midi, el, y) {
  if (!midi) return;
  const vel = velocityFor(el, y);
  el.classList.add('on');
  await ensureAudio();
  if (!state.piano) await selectInstrument(state.instrument, { silent: true });
  if (!state.piano) return;
  if (earlyRelease.has(midi)) {
    earlyRelease.delete(midi);
    return;
  }
  await state.piano.noteOn(midi, vel);
  if (earlyRelease.has(midi)) {
    earlyRelease.delete(midi);
    state.piano.noteOff(midi);
  }
}

function releaseNote(midi) {
  for (const el of document.querySelectorAll(`.key[data-midi="${midi}"]`)) el.classList.remove('on');
  if (state.piano && state.piano.voices.has(midi)) state.piano.noteOff(midi);
  else if (state.piano) earlyRelease.add(midi);
}

function bindKeys() {
  const host = $('keys');
  host.addEventListener('pointerdown', e => {
    const el = e.target.closest('.key');
    if (!el) return;
    e.preventDefault();
    try { host.setPointerCapture?.(e.pointerId); } catch (err) {}
    const midi = Number(el.dataset.midi);
    pointers.set(e.pointerId, midi);
    startNote(midi, el, e.clientY);
  });
  host.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const el = keyAt(e.clientX, e.clientY);
    if (!el) return;
    const midi = Number(el.dataset.midi);
    const held = pointers.get(e.pointerId);
    if (midi === held) return;
    releaseNote(held);
    pointers.set(e.pointerId, midi);
    startNote(midi, el, e.clientY);
  });
  const up = e => {
    if (!pointers.has(e.pointerId)) return;
    releaseNote(pointers.get(e.pointerId));
    pointers.delete(e.pointerId);
  };
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);
}

// ---------- controls ----------
function renderControls() {
  const host = $('controls');
  const settings = state.settings[state.instrument];
  host.innerHTML = '';
  host.scrollTop = 0;
  for (const c of CONTROLS) {
    const row = document.createElement('div');
    row.className = 'row';
    row.dataset.control = c.key;
    const top = document.createElement('div');
    top.className = 'row-top';
    const label = document.createElement('label');
    label.textContent = c.label;
    label.htmlFor = `c-${c.key}`;
    const out = document.createElement('output');
    out.id = `o-${c.key}`;
    out.textContent = Math.round(settings[c.key] * 100);
    top.append(label, out);
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `c-${c.key}`;
    input.min = '0';
    input.max = '100';
    input.value = String(Math.round(settings[c.key] * 100));
    const paint = () => input.style.setProperty('--fill', `${input.value}%`);
    paint();
    input.addEventListener('input', () => {
      const v = Number(input.value) / 100;
      settings[c.key] = v;
      out.textContent = String(Math.round(v * 100));
      paint();
      if (state.piano) state.piano.apply(settings);
      persist();
    });
    row.append(top, input);
    host.append(row);
  }
}

function renderInstruments() {
  const host = $('instruments');
  host.innerHTML = '';
  for (const inst of INSTRUMENTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.role = 'tab';
    b.textContent = inst.label;
    b.dataset.id = inst.id;
    b.setAttribute('aria-selected', String(inst.id === state.instrument));
    b.addEventListener('click', () => selectInstrument(inst.id));
    host.append(b);
  }
}

// ---------- recording ----------
function onRecorderMessage(e) {
  if (e.data === 'stopped') return;
  if (e.data && e.data.l) {
    state.chunks.push(e.data);
    if (!state.recording) finishRecording();
  }
}

async function startRecording() {
  await ensureAudio();
  if (!state.recorder) {
    status(TEXT.unsupported, true);
    return;
  }
  if (!state.piano) await buildPiano();
  state.chunks = [];
  state.recording = true;
  state.recordingStarted = performance.now();
  $('rec').dataset.on = '1';
  $('rec-label').textContent = 'وقّف';
  $('save').disabled = true;
  state.recorder.port.postMessage('start');
  status(TEXT.recording);
  tick();
}

function tick() {
  if (!state.recording) return;
  const ms = performance.now() - state.recordingStarted;
  $('clock').textContent = clockText(ms / 1000);
  if (ms / 1000 >= REC_MAX) stopRecording();
  else requestAnimationFrame(tick);
}

function clockText(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

function stopRecording() {
  if (!state.recording) return;
  state.recording = false;
  $('rec').dataset.on = '0';
  $('rec-label').textContent = 'سجّل';
  state.recorder.port.postMessage('stop');
  setTimeout(finishRecording, 60);
  if ((performance.now() - state.recordingStarted) / 1000 >= REC_MAX) status(TEXT.tooLong, true);
}

function finishRecording() {
  if (!state.chunks.length) {
    if (!$('save').disabled) status(TEXT.empty, true);
    return;
  }
  const frames = state.chunks.reduce((n, c) => n + c.l.length, 0);
  $('clock').textContent = clockText(frames / (state.ctx ? state.ctx.sampleRate : 48000));
  $('save').disabled = false;
  if (!state.recording) status(TEXT.stopped);
}

function* wavParts(chunks, rate) {
  const frames = chunks.reduce((n, c) => n + c.l.length, 0);
  const head = new Uint8Array(44);
  const view = new DataView(head.buffer);
  const id = (at, s) => {
    for (let i = 0; i < s.length; i++) head[at + i] = s.charCodeAt(i);
  };
  id(0, 'RIFF');
  view.setUint32(4, frames * 4 + 36, true);
  id(8, 'WAVE');
  id(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  id(36, 'data');
  view.setUint32(40, frames * 4, true);
  yield head;
  const block = 8192;
  let filled = 0;
  let out = new Uint8Array(block * 4);
  let dv = new DataView(out.buffer);
  let pos = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.l.length; i++) {
      const a = clamp(chunk.l[i], -1, 1);
      const b = clamp(chunk.r[i], -1, 1);
      dv.setInt16(pos, Math.round(a < 0 ? a * 32768 : a * 32767), true);
      dv.setInt16(pos + 2, Math.round(b < 0 ? b * 32768 : b * 32767), true);
      pos += 4;
      if (++filled === block) {
        yield out;
        out = new Uint8Array(block * 4);
        dv = new DataView(out.buffer);
        pos = 0;
        filled = 0;
      }
    }
  }
  if (filled) yield out.subarray(0, pos);
}

async function saveWav() {
  if (!state.chunks.length) return;
  const rate = state.ctx ? state.ctx.sampleRate : 48000;
  const name = `piano-room-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.wav`;
  const bridge = window.AndroidSave;
  status(TEXT.saving);
  try {
    if (bridge && bridge.begin) {
      const ok = v => {
        if (v !== 'OK') throw new Error(v);
      };
      ok(bridge.begin(name, 'audio/wav'));
      let i = 0;
      for (const part of wavParts(state.chunks, rate)) {
        ok(bridge.chunk(toBase64(part)));
        if (++i % 8 === 0) await new Promise(r => setTimeout(r, 0));
      }
      ok(bridge.end());
      status(TEXT.saved);
    } else {
      const parts = [...wavParts(state.chunks, rate)];
      const url = URL.createObjectURL(new Blob(parts, { type: 'audio/wav' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status(TEXT.download);
    }
  } catch (e) {
    status(TEXT.saveError, true);
  }
}

function toBase64(bytes) {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  return btoa(s);
}

// ---------- offline render + measurement used by the browser test ----------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const ur = re[i + k];
        const ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
      }
    }
  }
}

function analyze(buffer) {
  const rate = buffer.sampleRate;
  const l = buffer.getChannelData(0);
  const r = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : l;
  let peak = 0;
  let sum = 0;
  let crossings = 0;
  for (let i = 0; i < l.length; i++) {
    const v = (l[i] + r[i]) / 2;
    peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    sum += v * v;
    if (i && (v >= 0) !== (l[i - 1] + r[i - 1] >= 0)) crossings++;
  }
  const tailFrom = Math.max(0, l.length - Math.round(rate * 0.4));
  let tail = 0;
  for (let i = tailFrom; i < l.length; i++) {
    const v = (l[i] + r[i]) / 2;
    tail += v * v;
  }
  const n = 4096;
  const start = Math.max(0, Math.min(l.length - n, Math.round(rate * 0.12)));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    re[i] = l[start + i] * w;
  }
  fft(re, im);
  let num = 0;
  let den = 0;
  for (let k = 1; k < n / 2; k++) {
    const mag = Math.hypot(re[k], im[k]);
    num += mag * ((k * rate) / n);
    den += mag;
  }
  return {
    peak,
    rms: Math.sqrt(sum / l.length),
    tailRms: Math.sqrt(tail / Math.max(1, l.length - tailFrom)),
    zcr: crossings / (l.length / rate),
    centroid: den ? num / den : 0,
  };
}

async function renderOffline({ instrument = 'grand', settings, notes, seconds = 3, rate = 48000 }) {
  const inst = INSTRUMENTS.find(i => i.id === instrument);
  const pack = await loadPack(inst.pack);
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const bank = new Bank(ctx, 512 * 1024 * 1024);
  const merged = { ...inst.defaults, ...(settings || {}) };
  const piano = new Piano(ctx, { pack, preset: inst.preset, settings: merged, bank });
  piano.master.gain.cancelScheduledValues(0);
  piano.master.gain.value = 0.92 * merged.volume ** 1.4;
  for (const n of notes) {
    await piano.noteOn(n.midi, n.vel ?? 0.7, n.at ?? 0.05);
    if (n.hold !== undefined) piano.release(n.midi, (n.at ?? 0.05) + n.hold);
  }
  const rendered = await ctx.startRendering();
  return analyze(rendered);
}

// ---------- boot ----------
function boot() {
  $('version').textContent = VERSION;
  loadSettings();
  renderInstruments();
  renderControls();
  renderKeys();
  bindKeys();
  renderChords();
  bindChords();

  $('oct-down').addEventListener('click', () => {
    state.octaves[state.instrument] = clamp(octaveNow() - 1, -2, 2);
    persist();
    renderKeys();
  });
  $('oct-up').addEventListener('click', () => {
    state.octaves[state.instrument] = clamp(octaveNow() + 1, -2, 2);
    persist();
    renderKeys();
  });
  $('key-pick').addEventListener('click', openKeyPicker);
  $('picker').addEventListener('click', e => {
    if (e.target === $('picker')) $('picker').hidden = true;
  });
  $('sustain').addEventListener('click', () => {
    state.sustain = !state.sustain;
    $('sustain').setAttribute('aria-pressed', String(state.sustain));
    if (state.piano) state.piano.setSustain(state.sustain);
  });
  $('controls-toggle').addEventListener('click', () => {
    $('sheet').hidden = false;
  });
  $('sheet-close').addEventListener('click', () => {
    $('sheet').hidden = true;
  });
  $('rec').addEventListener('click', () => (state.recording ? stopRecording() : startRecording()));
  $('save').addEventListener('click', saveWav);
  $('about').addEventListener('click', () => $('dialog').showModal());
  $('close').addEventListener('click', () => $('dialog').close());
  $('notices').textContent = NOTICES;
  status(TEXT.tapStart);
  // Warm the graph and the first samples while the screen is still idle, so the first key press
  // sounds immediately instead of waiting for a fetch and a decode.
  ensureAudio()
    .then(() => buildPiano())
    .then(() => prefetchKeys())
    .catch(() => {});
  window.__piano = {
    version: VERSION,
    state,
    chordSet,
    renderOffline,
    analyze,
    load: () => selectInstrument(state.instrument, { silent: true }),
  };
}

boot();
