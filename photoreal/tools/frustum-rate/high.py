"""high.py <id>:<setting>:<crop y> ...: 30x high-pass of one moving frame and the still mean, every ray beside the setting; whole frames and a native crop."""
import sys, numpy as np
sys.argv, args = sys.argv[:1], sys.argv[1:]
import look as L, study as S
for a in args:
    n, set_, y = a.split(':'); y = int(y); ims = []
    for k, t in (('one', 'one moving frame'), ('mean', 'still mean')):
        for b, u in (('whole_e0.012', 'every ray'), (set_, set_)): ims.append((L.high(L.rd(f'{n}-{b}-{k}')), f'x30, {t}, {u}'))
    L.sheet([L.lab(*i) for i in ims], S.W, S.H).resize((2016, 1260), 3).save(f'{L.O}/{n}-{set_}-high.png')
    L.sheet([L.lab(x[y:y + 560, 1100:2000], t) for x, t in ims], 900, 560).save(f'{L.O}/{n}-{set_}-high-crop.png')
