import struct
import sys

sys.path.insert(0, 'tools')
from sf2 import SoundFont

sf = SoundFont('/tmp/sf2/ms.sf2')
ps = sf.presets()
print('presets', len(ps), ps[0])
pbag = sf.recs(b'pbag', 4)
pgen = sf.recs(b'pgen', 4)
print('pbag', len(pbag), 'pgen', len(pgen))
print('pbag0', struct.unpack('<HH', pbag[0]), 'pbag1', struct.unpack('<HH', pbag[1]))
print('first gens', [struct.unpack('<Hh', pgen[g]) for g in range(0, 6)])
for p in ps[:3]:
    print(p['name'], 'zones', len(sf.preset_zones(p)))
