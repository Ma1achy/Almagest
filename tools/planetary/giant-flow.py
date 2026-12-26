#!/usr/bin/env python3
"""Kept days of the old flow.py for giant-maps.ts: giant-flow.py RUN.npz OUT.flow DAYS     DAYS: how many of the last are written (the kind's window and a little)."""
import json, sys, numpy as np
z = np.load(sys.argv[1]); t = z['t']; k = t >= t[-1] - float(sys.argv[3]) * 86400; h = json.dumps(dict(ny=int(z['psi'].shape[1]), winds=len(z['u']), t=t[k].tolist(), births=z['births'].tolist())).encode(); h += b' ' * (-(4 + len(h)) % 4)
with open(sys.argv[2], 'wb') as f: f.write(np.uint32(len(h)).tobytes() + h + z['u'].astype('<f4').tobytes() + z['psi'][k].astype('<f4').tobytes())
