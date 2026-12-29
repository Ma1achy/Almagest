#!/bin/zsh
# oldclip.sh <script.py> <n>: the same, over the first Sun clip (frame 0 whole, the rest one crop).
OMP_NUM_THREADS=3 nice python3 -c "
import sys, json, numpy as np; sys.dont_write_bytecode = True; import study as S
S.meta = lambda v: json.load(open(S.ROOT + 'planes-old/segs-' + v + '.json'))
def load(v, k, kind, crop=None):
    ch = 1 if kind == 'steps' else 4; whole = k == 0; a = np.memmap(f'{S.ROOT}planes-old/{v}-{k}-{kind}.f32', 'f4', 'r', shape=(16, 945, 1512, ch) if whole else (16, 480, 768, ch))
    a = np.array(a[:, 232:712, 372:1140] if whole else a); return a[..., 0] if ch == 1 else a
S.load = load; _r = S.rgba; _m = np.memmap; np.memmap = lambda f, *a, **k: _m(f.replace('/planes/', '/planes-old/'), *a, **k)
sys.argv = ['$1', 'sun', '$2', '372,232,768,480', 'seg64', '${3:-1}']; exec(open('$1').read())"
