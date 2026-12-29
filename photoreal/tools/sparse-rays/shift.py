"""shift.py <prefix> <k> <arm> ...: least-squares displacement (px) of an arm against the reference, per block of a 6 x 4 grid."""
import sys, numpy as np
from score import load, hp, grow, box
p, k = sys.argv[1], sys.argv[2]
r = box(load(f'{p}-ref-{k}').mean(-1), 3); hr = r - box(r, 15)
ok = ~grow(np.abs(hp(load(f'{p}-ref-{k}'))) > 15)
gy, gx = np.gradient(r)
for a in sys.argv[3:]:
    x = box(load(f'{p}-{a}-{k}').mean(-1), 3); e = (x - box(x, 15)) - hr
    out = []
    for j in range(4):
        row = []
        for i in range(6):
            s = np.s_[j * 472:(j + 1) * 472, i * 504:(i + 1) * 504]; m = ok[s]
            X, Y, E = gx[s][m], gy[s][m], e[s][m]
            A = np.array([[X @ X, X @ Y], [X @ Y, Y @ Y]]); d = -np.linalg.solve(A, [X @ E, Y @ E]); row.append(f'{d[0]:+.2f},{d[1]:+.2f}')
        out.append('  '.join(row))
    print(a); print('\n'.join(out))
