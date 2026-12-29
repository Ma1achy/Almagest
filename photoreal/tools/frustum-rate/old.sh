#!/bin/zsh
# old.sh <script.py> <x,y,w,h>: run on the first Sun capture (base 8e881b28, 64 phases, filter 0.03).
OMP_NUM_THREADS=3 nice python3 -c "
import sys, json, numpy as np; sys.dont_write_bytecode = True; import study as S
S.meta = lambda v: json.load(open(S.ROOT + 'planes-old/segs-' + v + '.json')); _m = np.memmap; np.memmap = lambda f, *a, **k: _m(f.replace('/planes/', '/planes-old/'), *a, **k)
sys.argv = ['$1', '${3:-sun}', '0', '$2', 'seg64']; exec(open('$1').read())"
