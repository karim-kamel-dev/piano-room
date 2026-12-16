"""Minimal SoundFont 2 reader: enough to pull one preset's samples out as a playable pack.

Reads the RIFF/sfbk container, the pdta hydra (phdr, pbag, pgen, pinst, ibag, igen, shdr) and the
16-bit PCM sample data, then resolves each preset zone down to sample zones with their key range,
velocity range, root key, loop points and tuning.
"""
import struct
import sys


def read_chunks(data, pos, end):
    out = []
    while pos < end - 8:
        cid = data[pos:pos + 4]
        size = struct.unpack('<I', data[pos + 4:pos + 8])[0]
        body = data[pos + 8:pos + 8 + size]
        out.append((cid, body))
        pos += 8 + size + (size & 1)
    return out


class SoundFont:
    def __init__(self, path):
        self.data = open(path, 'rb').read()
        riff, size, kind = struct.unpack('<4sI4s', self.data[:12])
        assert riff == b'RIFF' and kind == b'sfbk', 'not a soundfont'
        self.lists = {}
        for cid, body in read_chunks(self.data, 12, 8 + size):
            if cid != b'LIST':
                continue
            ltype = body[:4]
            self.lists[ltype] = {c: b for c, b in read_chunks(body, 4, len(body))}
        self.pdta = self.lists[b'pdta']
        self.smpl = self.lists[b'sdta'][b'smpl']

    def recs(self, name, size):
        body = self.pdta[name]
        return [body[i:i + size] for i in range(0, len(body), size)]

    def presets(self):
        phdr = self.recs(b'phdr', 38)
        out = []
        for i in range(len(phdr) - 1):
            name = phdr[i][:20].split(b'\x00')[0].decode('latin-1').strip()
            preset, bank, bag = struct.unpack('<HHH', phdr[i][20:26])
            nxt = struct.unpack('<H', phdr[i + 1][24:26])[0]
            out.append({'name': name, 'preset': preset, 'bank': bank, 'bag': bag, 'bag_end': nxt})
        return out

    def instruments(self):
        pinst = self.recs(b'inst' if b'inst' in self.pdta else b'pinst', 22)
        out = []
        for i in range(len(pinst) - 1):
            name = pinst[i][:20].split(b'\x00')[0].decode('latin-1').strip()
            bag = struct.unpack('<H', pinst[i][20:22])[0]
            nxt = struct.unpack('<H', pinst[i + 1][20:22])[0]
            out.append({'name': name, 'bag': bag, 'bag_end': nxt})
        return out

    def samples(self):
        shdr = self.recs(b'shdr', 46)
        out = []
        for i in range(len(shdr) - 1):
            name = shdr[i][:20].split(b'\x00')[0].decode('latin-1').strip()
            start, end, loop_start, loop_end, rate = struct.unpack('<IIIII', shdr[i][20:40])
            root, correction, link, stype = struct.unpack('<BbHH', shdr[i][40:46])
            out.append({'name': name, 'start': start, 'end': end, 'loop_start': loop_start,
                        'loop_end': loop_end, 'rate': rate, 'root': root,
                        'correction': correction, 'type': stype})
        return out

    def zones(self, bag, bag_end, bag_chunk=b'pbag', gen_chunk=b'pgen'):
        pbag = self.recs(bag_chunk, 4)
        pgen = self.recs(gen_chunk, 4)
        zones = []
        for b in range(bag, min(bag_end, len(pbag) - 1)):
            g_start = struct.unpack('<H', pbag[b][:2])[0]
            g_end = struct.unpack('<H', pbag[b + 1][:2])[0]
            gens = {}
            for g in range(g_start, g_end):
                op, amount = struct.unpack('<Hh', pgen[g])
                gens.setdefault(op, amount)
            zones.append(gens)
        return zones

    def preset_zones(self, preset):
        """Every sample zone reachable from a preset, with the preset and instrument generators merged."""
        pzones = self.zones(preset['bag'], preset['bag_end'])
        instruments = self.instruments()
        samples = self.samples()
        out = []
        for pgens in pzones:
            inst_index = pgens.get(41)
            if inst_index is None or inst_index >= len(instruments):
                continue
            inst = instruments[inst_index]
            for igens in self.zones(inst['bag'], inst['bag_end'], b'ibag', b'igen'):
                sample_id = igens.get(53)
                if sample_id is None or sample_id >= len(samples):
                    continue
                merged = dict(igens)
                for k, v in pgens.items():
                    if k != 41:
                        merged.setdefault(k, v)
                s = samples[sample_id]
                out.append({
                    'sample': s,
                    'key_lo': merged.get(43, 0) & 0xff,
                    'key_hi': (merged.get(43, 127) >> 8) & 0xff,
                    'vel_lo': merged.get(44, 0) & 0xff,
                    'vel_hi': (merged.get(44, 127) >> 8) & 0xff,
                    'root': merged.get(58, s['root']),
                    'coarse': merged.get(51, 0),
                    'fine': merged.get(52, 0),
                    'mode': merged.get(54, 0),
                    'start_off': merged.get(0, 0),
                    'end_off': merged.get(1, 0),
                    'loop_start_off': merged.get(2, 0),
                    'loop_end_off': merged.get(3, 0),
                    'attenuation': merged.get(48, 0),
                    'instrument': inst['name'],
                })
        return out


if __name__ == '__main__':
    sf = SoundFont(sys.argv[1])
    names = sys.argv[2:]
    for p in sf.presets():
        if not names or any(n.lower() in p['name'].lower() for n in names):
            zones = sf.preset_zones(p)
            roots = sorted({z['root'] for z in zones})
            print(f"{p['bank']:3d}/{p['preset']:3d} {p['name'][:32]:32s} zones={len(zones):3d} roots={len(roots)} {roots[:14]}")
