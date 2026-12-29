"""far.py <capture> <frame> <x,y,w,h> [ref kind]: fewer rays for far dust, scored against the exact segments of the same frame."""
import sys, json, numpy as np, study as S
v, k = sys.argv[1], int(sys.argv[2]); S.CROP = [int(a) for a in sys.argv[3].split(',')]; kind = sys.argv[4] if len(sys.argv) > 4 else 'exact'
m = S.meta(v); kext = np.array(m['camera'][k]['kext'][:3], 'f4'); sc = S.scale(m, k); R = m['radii']; at = S.CROP[:2]
one, ref, st = (S.load(v, k, x) for x in ('seg1', kind, 'steps')); full, now = S.compose(ref, kext)[0], S.compose(one, kext)[0]
disp = S.Display(S.upsample(S.tent(now * sc)), S.rgba(v, k)); D = lambda E, t=False: disp(S.upsample(S.tent(E * sc) if t else E * sc))
X = D(full); B = D(now, True); sh = st.sum((1, 2)) / st.sum()
print(v, k, S.CROP, 'steps/ray %.0f' % st.sum(0).mean(), 'tau %.1f' % S.compose(ref, kext)[1].mean(), 'proxy %.1f' % disp.resid, 'lane use %.3f' % S.group_use(st.sum(0)))
print(' share nearer than', ' '.join(f'{r*S.KPC:.2f}:{c:.2f}' for r, c in zip(R, sh.cumsum())))
print(' light over exact', np.round(now.mean((0, 1)) / full.mean((0, 1)), 3), ' today, one moving frame', S.show(S.score(B, X)), 'texture', np.round(S.bands(B, X), 2), ' tent alone', S.show(S.score(D(full, True), X)), np.round(S.bands(D(full, True), X), 2))
ARMS = {'1:2': [(1, 2)], '1:2 4.8:4': [(1, 2), (4.8, 4)], '.5:2 2.9:4': [(.5, 2), (2.9, 4)], '1.7:2 8:4': [(1.7, 2), (8, 4)], '2.9:2': [(2.9, 2)], '2.9:2 10.5:4': [(2.9, 2), (10.5, 4)], '4.8:2': [(4.8, 2)], '8:2': [(8, 2)], 'all:2 but .25-.5': [(.25, 2)]}
STEPS = {x: S.load(v, k, f'step{x}') for x in (2, 4)} if kind == 'exact' else {}
for x, g in STEPS.items():
    b = D(S.compose(g, kext)[0], True); print(f' every ray, steps/{x}: work {x}', S.show(S.score(b, X)), 'texture', np.round(S.bands(b, X), 2))
out = []
for n, cuts in ARMS.items():
    for tag, o in (('point', {}), ('cubic', dict(order=3)), ('box', dict(box=True, order=3))) if n in ('1:2', '1:2 4.8:4') else (('cubic', dict(order=3)),):
        a = D(S.graded(ref, kext, R, cuts, at, **o)[0]); f = D(S.graded(one, kext, R, cuts, at, **o)[0], True); q = dict(arm=n, how=tag, work=S.work(st, R, cuts), shape=S.score(a, X), texture=S.bands(a, X), grid=S.blocks(a, X, cuts[-1][1]), frame=S.score(f, X)); out.append(q)
        for x, g in STEPS.items():
            if tag == 'cubic': b = D(S.graded(g, kext, R, cuts, at, **o)[0], True); q[f'frame{x}'] = S.score(b, X); q[f'ftexture{x}'] = S.bands(b, X)
        print(f"  {n:17s} {tag:6s} work {q['work']:.3f} | shape {S.show(q['shape'])} texture {np.round(q['texture'], 2)} grid {q['grid']:.2f} | one frame {S.show(q['frame'])}" + ''.join(f" | steps/{x} work {x*q['work']:.2f} {S.show(q[f'frame{x}'])} {np.round(q[f'ftexture{x}'], 2)}" for x in STEPS if f'frame{x}' in q), flush=True)
json.dump(out, open(f"{S.ROOT}raw/far-{v}-{k}-{sys.argv[3]}.json", 'w'))
