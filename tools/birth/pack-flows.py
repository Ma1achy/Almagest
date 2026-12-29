#!/usr/bin/env python3
"""Pack the solved flows of cloud/planet-discs-2 and -3 for the engine. python3 pack-flows.py FOLDER_OF_NPZ
A file: 64-bit numbers nr, nf, rows and columns of the heat map, edge, cavity (0 or 1), number of planets; the planets (radius, mass, angle); the radii; then gas, sand and heat as half floats.
Edge and cavity are those of the entry in flow.LIBRARY (planet-discs-2/flow.py, planet-discs-3/flows.py)."""
import pathlib, sys
import numpy as np
OF = dict(trio={}, cavity=dict(cavity=.75), heavy=dict(edge=1.9), fed=dict(edge=1.8), giants=dict(cavity=.85), companion=dict(edge=1.25), vortex=dict(cavity=.8), chain={}, arms=dict(edge=1.6), late={})
out = pathlib.Path(__file__).resolve().parents[2] / 'src/photometric/body/birth/flow'; out.mkdir(exist_ok=True)
for n, e in OF.items():
    if not (pathlib.Path(sys.argv[1]) / f'flow-{n}.npz').exists(): continue
    z = np.load(pathlib.Path(sys.argv[1]) / f'flow-{n}.npz'); s, t, p = z['S'], z['T'], z['planets']
    head = np.concatenate([[*s.shape, *t.shape, e.get('edge', 2.2), float('cavity' in e), len(p)], p.ravel(), z['rc']]).astype('<f8')
    (out / f'{n}.flow').write_bytes(head.tobytes() + b''.join(z[k].astype('<f2').tobytes() for k in 'SDT')); print(n, s.shape, t.shape, len(p))
