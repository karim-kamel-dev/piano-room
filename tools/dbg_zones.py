import sys

sys.path.insert(0, 'tools')
from sf2 import SoundFont

sf = SoundFont('/tmp/sf2/ms.sf2')
names = ['Acoustic Bass', 'Electric Bass', 'Acoustic Guitar', 'Steel', 'Finger']
for p in sf.presets():
    if any(n.lower() in p['name'].lower() for n in names):
        zs = sf.preset_zones(p)
        if not zs:
            continue
        roots = sorted({(z['root'], z['sample']['rate']) for z in zs})
        vels = sorted({(z['vel_lo'], z['vel_hi']) for z in zs})
        keys = (min(z['key_lo'] for z in zs), max(z['key_hi'] for z in zs))
        loops = sum(1 for z in zs if z['mode'] == 1)
        print(f"{p['bank']}/{p['preset']} {p['name']} zones={len(zs)} roots={len(roots)} keys={keys} vels={vels[:6]} looped={loops}")
        print('   roots:', [r for r, _ in roots][:20], 'rates:', sorted({r for _, r in roots})[:4])
        print('   sample names:', [z['sample']['name'] for z in zs[:6]])
