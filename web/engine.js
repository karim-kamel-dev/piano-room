// Sample-based keyboard engine. One sample bank per instrument pack; every pack is a set of
// root notes, each recorded at several velocity layers. A note plays the nearest root and is
// pitched by playbackRate, so a small bank covers the whole keyboard.

export const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Keeps decoded sample memory bounded on a phone: decoded audio is ~4 bytes per frame per
// channel, and a full grand bank decoded at once would be hundreds of megabytes.
export class Bank {
  constructor(ctx, cap = 56 * 1024 * 1024) {
    this.ctx = ctx;
    this.cache = new Map();
    this.pending = new Map();
    this.bytes = 0;
    this.cap = cap;
  }
  url(pack, midi, layer) {
    return `packs/${pack}/${midi}-${layer}.ogg`;
  }
  async get(pack, midi, layer) {
    const key = `${pack}/${midi}-${layer}`;
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    if (this.pending.has(key)) return this.pending.get(key);
    const job = (async () => {
      const res = await fetch(this.url(pack, midi, layer));
      if (!res.ok) throw new Error(`sample ${key} ${res.status}`);
      const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
      this.cache.set(key, buf);
      this.bytes += buf.length * 4 * buf.numberOfChannels;
      this.trim();
      return buf;
    })().finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }
  trim() {
    while (this.bytes > this.cap && this.cache.size > 12) {
      const [oldKey, oldBuf] = this.cache.entries().next().value;
      this.cache.delete(oldKey);
      this.bytes -= oldBuf.length * 4 * oldBuf.numberOfChannels;
    }
  }
  prefetch(pack, roots, layerIndexes) {
    const jobs = [];
    for (const root of roots) {
      const n = Math.min(root.layers, Math.max(...layerIndexes) + 1);
      for (const i of layerIndexes) if (i < n) jobs.push(this.get(pack, root.midi, i + 1).catch(() => null));
    }
    return Promise.all(jobs);
  }
}

// Nearest root note in the bank, and the layer whose band holds this velocity.
export function pick(roots, midi, vel) {
  let best = roots[0];
  let dist = Infinity;
  for (const r of roots) {
    const d = Math.abs(r.midi - midi);
    if (d < dist) {
      dist = d;
      best = r;
    }
  }
  const layers = best.layers;
  const layer = clamp(Math.floor(vel * layers), 0, layers - 1) + 1;
  return { root: best, layer };
}

export function impulse(ctx, seconds, spread = 0) {
  const n = Math.max(1, Math.round(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  let seed = 331997 + Math.round(seconds * 977);
  for (let c = 0; c < 2; c++) {
    const a = buf.getChannelData(c);
    let filtered = 0;
    const pre = Math.round(ctx.sampleRate * 0.014);
    for (let i = pre; i < n; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      filtered = 0.42 * filtered + 0.58 * (seed / 2147483648 - 1);
      a[i] = filtered * (1 - i / n) ** (2.6 - spread) * Math.min(1, (i / ctx.sampleRate - 0.014) * 90);
    }
    for (const [ms, level] of [[21, 0.3], [34, 0.2], [48, 0.14], [69, 0.09]]) {
      a[Math.round(((ms + c * 5) * ctx.sampleRate) / 1000)] += level;
    }
  }
  return buf;
}

export function shelf(ctx, type, freq, gain, q) {
  const n = ctx.createBiquadFilter();
  n.type = type;
  n.frequency.value = freq;
  if (gain !== undefined) n.gain.value = gain;
  if (q !== undefined) n.Q.value = q;
  return n;
}

// settings: volume, tone, body, room (0..1), roomSize (0..1), touch (0..1)
export class Piano {
  constructor(ctx, { pack, preset, settings, bank, output }) {
    this.ctx = ctx;
    this.pack = pack;
    this.preset = preset;
    this.settings = { ...settings };
    this.bank = bank;
    this.roots = pack.roots;
    this.voices = new Map();
    this.held = new Set();
    this.sustain = false;
    this.seq = 0;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 14;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.14;
    this.master = ctx.createGain();
    this.master.gain.value = 0;

    this.bus = ctx.createGain();
    this.bus.gain.value = preset.gain;
    this.lp = shelf(ctx, 'lowpass', preset.lp, 0.7);
    this.body = shelf(ctx, 'lowshelf', 190);
    this.air = shelf(ctx, 'highshelf', 3100);
    this.dry = ctx.createGain();
    this.send = ctx.createGain();
    this.wet = ctx.createGain();
    this.verb = ctx.createConvolver();
    this.verb.buffer = impulse(ctx, 1.6);

    this.bus.connect(this.lp).connect(this.body).connect(this.air);
    this.air.connect(this.dry).connect(this.master);
    this.air.connect(this.send).connect(this.verb).connect(this.wet).connect(this.master);
    this.master.connect(this.limiter);
    this.limiter.connect(output || ctx.destination);
    this.apply(this.settings, 0);
  }

  apply(s, glide = 0.05) {
    Object.assign(this.settings, s);
    const t = this.ctx.currentTime;
    const set = (param, value) => {
      if (glide > 0) param.setTargetAtTime(value, t, glide);
      else param.value = value;
    };
    set(this.master.gain, 0.92 * this.settings.volume ** 1.4);
    // tone 0 = dark, 1 = bright
    const tone = this.settings.tone;
    set(this.lp.frequency, Math.min(this.preset.lp, 700 + tone ** 2 * 20000));
    set(this.body.gain, (this.settings.body - 0.5) * 16);
    set(this.air.gain, (tone - 0.5) * 15);
    set(this.wet.gain, this.settings.room ** 1.3 * 0.9);
    set(this.dry.gain, 1 - this.settings.room * 0.32);
    if (this.roomSize !== this.settings.roomSize) {
      this.roomSize = this.settings.roomSize;
      const secs = 0.7 + this.settings.roomSize * 2.6;
      const buf = impulse(this.ctx, secs, this.settings.roomSize);
      this.verb.buffer = buf;
    }
  }

  setSustain(on) {
    this.sustain = on;
    if (!on) for (const midi of [...this.held]) this.release(midi);
  }

  async noteOn(midi, rawVel, when) {
    // touch 0 = soft curve (a light press stays quiet), touch 1 = hard (light presses already loud)
    const vel = clamp(rawVel ** (2.4 - 1.9 * this.settings.touch), 0.05, 1);
    const { root, layer } = pick(this.roots, midi, vel);
    let buffer;
    try {
      buffer = await this.bank.get(this.pack.name, root.midi, layer);
    } catch (e) {
      return null;
    }
    const ctx = this.ctx;
    const now = Math.max(when ?? 0, ctx.currentTime + 0.004);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 2 ** ((midi - root.midi) / 12);
    const gain = ctx.createGain();
    // The recorded layer already carries the dynamics; this only bridges between layers.
    const band = (layer - 0.5) / root.layers;
    const rel = clamp(vel / Math.max(band, 0.12), 0.55, 1.5);
    const peak = clamp(0.52 + 0.48 * vel, 0, 1) * rel;
    const attack = this.preset.attack;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), now + attack);
    // Single-layer banks get their dynamics from level alone, which sounds flat; opening a filter
    // with velocity brings back the brighter timbre of a harder stroke.
    if (this.preset.velocityTone) {
      const tone = shelf(ctx, 'lowpass', 8000, 0.4);
      const { lo, hi } = this.preset.velocityTone;
      tone.frequency.value = clamp(lo + (hi - lo) * vel, 200, 18000);
      src.connect(gain).connect(tone).connect(this.bus);
    } else {
      src.connect(gain).connect(this.bus);
    }
    src.start(now);
    const voice = { midi, src, gain, peak, started: now, released: false, seq: this.seq++ };
    const previous = this.voices.get(midi);
    if (previous) this.stopVoice(previous, 0.02);
    this.voices.set(midi, voice);
    this.held.add(midi);
    this.steal();
    return voice;
  }

  noteOff(midi) {
    this.held.delete(midi);
    if (this.sustain) return;
    this.release(midi);
  }

  release(midi, when) {
    const voice = this.voices.get(midi);
    if (!voice || voice.released) return;
    voice.released = true;
    const t = Math.max(when ?? 0, this.ctx.currentTime);
    const rel = this.preset.release;
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(voice.peak, t);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, t + rel);
    voice.src.stop(t + rel + 0.05);
    voice.src.onended = () => {
      if (this.voices.get(midi) === voice) this.voices.delete(midi);
    };
  }

  stopVoice(voice, fade) {
    const t = this.ctx.currentTime;
    voice.released = true;
    voice.gain.gain.cancelScheduledValues(t);
    voice.gain.gain.setValueAtTime(Math.max(voice.peak, 0.0001), t);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    voice.src.stop(t + fade + 0.02);
  }

  // 24 voices is plenty for ten fingers and a held pedal; oldest released voice goes first.
  steal() {
    if (this.voices.size <= 24) return;
    const list = [...this.voices.values()].sort((a, b) => (a.released === b.released ? a.seq - b.seq : a.released ? -1 : 1));
    for (const voice of list) {
      if (this.voices.size <= 24) break;
      this.voices.delete(voice.midi);
      this.stopVoice(voice, 0.03);
    }
  }
}
