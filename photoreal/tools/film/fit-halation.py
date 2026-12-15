"""Score --sources sweeps against the labelled 800T scans.

python3 tools/film/fit-halation.py real_q.json bench-dir [bench-dir ...]
Each bench-dir receives measurements.json, pairs.json and a CIELAB table.
Use identical scenes, scales and exposure ranges for all fit candidates.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path

import numpy as np

from halo_source import measure, RINGS


def measurements(folder):
    sweep = json.loads((folder / 'cinestill.json').read_text())['sources']
    pitch = sweep['pitchUm']
    h, w = sweep['H'], sweep['W']
    for scene in sorted(sweep['renders'], key=lambda r: r['name']):
        emitter = h//2, w//2
        name = scene['type']
        if name.startswith('tail_light'):
            scale = scene['scale']/pitch
            emitter = round(h/2-70*scale), round(w/2-620*scale)
        elif name.startswith('window'):
            emitter = None
        path = folder / (scene['name']+'.png')
        for row in measure(str(path), w*pitch/1000, emitter=emitter):
            yield dict(row, type=name, scale=scene['scale'], ev=scene['ev'])


def cost(a, b):
    return (abs(np.log(a['core_mm']/b['core_mm'])) +
            abs(a['rings']['0.1']['raw'][0]-b['rings']['0.1']['raw'][0])/25)


def profile(group):
    # Median linear red excess at .125, .175, .225, .275, .35, .45 and .55 mm.
    return np.nanmedian(np.array([r['profile'] for r in group], float)[:, 4:11, 1], axis=0)


def colour(group, ring):
    values = [r['rings'][ring]['ex_lab'] for r in group if r['rings'][ring]['ex_lab']]
    if not values:
        return None
    _, c, h = np.array(values).T
    angle = np.angle(np.mean(np.exp(1j*np.radians(h))))
    return np.median(c)*np.exp(1j*angle)


def cell(z):
    return '—' if z is None else f'{np.angle(z, deg=True)%360:.0f}/{abs(z):.0f}'


def score(real, folder):
    rows = list(measurements(folder))
    (folder/'measurements.json').write_text(json.dumps(rows))
    types = defaultdict(list)
    for row in rows:
        types[row['type']].append(row)
    groups = defaultdict(list)
    aliases = {'other_white_point': ['led_street_cool', 'led_street_warm'],
               'tail_light': ['tail_light', 'tail_light_filament']}
    for scan in real:
        name = scan['type']
        candidates = [r for key in aliases.get(name, [name]) for r in types[key]]
        if candidates:
            groups[name].append((scan, min(candidates, key=lambda r: cost(scan, r))))
    pairs, losses = {}, []
    table = ['| Source | n | .1 mm scan | render | .25 mm scan | render | .5 mm scan | render |',
             '|---|---:|---:|---:|---:|---:|---:|---:|']
    for name, matches in groups.items():
        pairs[name] = [[r[k] for r in pair for k in ('file', 'centre', 'px_mm')] for pair in matches]
        scans, renders = zip(*matches)
        radial = np.mean(abs(profile(scans)-profile(renders)))
        cells = [name, str(len(scans))]
        for ring in RINGS:
            a, b = colour(scans, ring), colour(renders, ring)
            cells.extend((cell(a), cell(b)))
            if a is not None and b is not None:
                losses.extend([radial+abs(a-b)/100]*len(scans))
        table.append('| '+' | '.join(cells)+' |')
    if not losses:
        raise ValueError('No matched source colours')
    (folder/'pairs.json').write_text(json.dumps(pairs))
    (folder/'comparison.md').write_text('\n'.join(table)+'\n')
    print(folder, len(groups), 'types, loss', np.mean(losses))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('labels', type=Path)
    parser.add_argument('folders', type=Path, nargs='+')
    args = parser.parse_args()
    for directory in args.folders:
        score(json.loads(args.labels.read_text()), directory)
