"""Turn one SoundFont preset into a sample pack the app can load.

Every pack is a folder of Ogg Vorbis files named <midi>-<layer>.ogg plus manifest.json. Samples are
mono, trimmed to a fixed length, loop-extended where the SoundFont has loop points, and peak
normalised so the instrument presets in the app decide the level.
"""
import json
import os
import struct
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from sf2 import SoundFont  # noqa: E402


def pcm(sf, zone):
    s = zone['sample']
    start = s['start'] + zone['start_off']
    end = s['end'] + zone['end_off']
    loop_start = s['loop_start'] + zone['loop_start_off']
    loop_end = s['loop_end'] + zone['loop_end_off']
    raw = sf.smpl[start * 2:end * 2]
    data = np.frombuffer(raw, dtype='<i2').astype(np.float64) / 32768.0
    return data, loop_start - start, loop_end - start, s['rate']


def extend(data, loop_start, loop_end, looped, rate, seconds):
    target = int(seconds * rate)
    if looped and 0 <= loop_start < loop_end <= len(data) and loop_end - loop_start > rate * 0.05:
        body = data[loop_start:loop_end]
        xfade = max(1, int(0.02 * rate))
        ramp = np.linspace(0, 1, xfade)
        out = data[:loop_end].copy()
        while len(out) < target:
            seg = body.copy()
            if len(out) > xfade:
                seg[:xfade] = seg[:xfade] * ramp + out[-xfade:] * (1 - ramp)
                out = out[:-xfade]
            out = np.concatenate([out, seg])
        data = out
    if len(data) > target:
        data = data[:target]
    fade = min(len(data) // 4, int(0.35 * rate))
    if fade > 0:
        data = data.copy()
        data[-fade:] *= np.linspace(1, 0, fade) ** 1.4
    fade_in = min(len(data) // 10, int(0.003 * rate))
    if fade_in > 0:
        data = data.copy()
        data[:fade_in] *= np.linspace(0, 1, fade_in)
    peak = float(np.max(np.abs(data))) or 1.0
    return (data / peak * 0.9).astype('<f4')


def build(sf2_path, preset_name, pack_name, out_dir, seconds=3.2, root_step=1, max_roots=14):
    sf = SoundFont(sf2_path)
    preset = next((p for p in sf.presets() if p['name'].lower() == preset_name.lower()), None)
    if preset is None:
        preset = next((p for p in sf.presets() if preset_name.lower() in p['name'].lower()), None)
    if preset is None:
        raise SystemExit(f'preset {preset_name} not found')
    zones = sf.preset_zones(preset)
    by_root = {}
    for z in zones:
        root = z['root'] + z['coarse']
        by_root.setdefault(root, []).append(z)
    roots = sorted(by_root)
    if len(roots) > max_roots:
        keep = [roots[round(i * (len(roots) - 1) / (max_roots - 1))] for i in range(max_roots)]
        roots = sorted(set(keep))
    os.makedirs(out_dir, exist_ok=True)
    total = 0
    entries = []
    for root in roots:
        zone = max(by_root[root], key=lambda z: z['key_hi'] - z['key_lo'])
        data, loop_start, loop_end, rate = pcm(sf, zone)
        audio = extend(data, loop_start, loop_end, zone['mode'] == 1, rate, seconds)
        dst = os.path.join(out_dir, f'{root}-1.ogg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-',
                        '-ac', '1', '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '2', dst], input=audio.tobytes(), check=True)
        total += os.path.getsize(dst)
        entries.append({'midi': root, 'layers': 1})
    manifest = {'name': pack_name, 'label': preset['name'], 'layers': 1, 'roots': entries}
    json.dump(manifest, open(os.path.join(out_dir, 'manifest.json'), 'w'), indent=1)
    print(f"{pack_name}: preset={preset['name']} roots={len(entries)} {[e['midi'] for e in entries]} "
          f"KB={total // 1024}")


if __name__ == '__main__':
    build('/tmp/sf2/ms.sf2', sys.argv[1], sys.argv[2], sys.argv[3],
          seconds=float(sys.argv[4]) if len(sys.argv) > 4 else 3.2)
