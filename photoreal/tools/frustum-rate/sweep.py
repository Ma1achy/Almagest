"""sweep.py <view>: near-coarse/far-full, uniform-coarse and the per-tile oracle, frame 0, one crop. Light in, display levels out."""
import sys, json
import numpy as np, study as S
v = sys.argv[1]; S.CROP[:] = json.loads(sys.argv[2]) if len(sys.argv) > 2 else S.CROP; m = S.meta(v); c = m['camera'][0]; kext = np.array(c['kext'][:3], 'f4'); kv = float(kext.mean()); sc = S.scale(m, 0)
one, ref, steps = (S.load(v, 0, k) for k in ('seg1', 'seg64', 'steps')); K = S.K
cum = steps.sum((1, 2)); share = cum / cum.sum(); tot = steps.sum(0); r = dict(view=v, radii=m['radii'], steps=float(tot.mean()), share=share.tolist(), use16x2=S.group_use(tot), use8x4=S.group_use(tot, 8, 4))
print(v, S.CROP, 'steps/ray %.0f' % r['steps'], 'lane use 16x2 %.3f 8x4 %.3f' % (r['use16x2'], r['use8x4'])); print('step share by segment', share.round(3)); print('cumulative', share.cumsum().round(3))
far1 = [S.compose(one, kext, j) for j in range(K + 1)]; farR = [S.compose(ref, kext, j) for j in range(K + 1)]
near1 = [S.compose(one, kext, 0, j) for j in range(K + 1)]; nearR = [S.compose(ref, kext, 0, j) for j in range(K + 1)]
disp = S.Display(S.upsample(S.tent(far1[0][0] * sc)), S.rgba(v, 0)); r['proxy_resid'] = disp.resid; print('proxy median residual', disp.resid)
D = lambda E, t=True: disp(S.upsample(S.tent(E * sc) if t else E * sc))
R = D(farR[0][0], False); RT = D(farR[0][0]); base = D(far1[0][0])
r['base'] = S.score(base, R); print('base moving vs ref     ', S.show(r['base'])); r['tent_only'] = S.score(RT, R); print('ref through the tent   ', S.show(r['tent_only']))
rows = []
def arm(name, work, E1, ER):
    a = D(E1); q = dict(name=name, work=float(work), moving=S.score(a, R), soft=S.score(D(ER), RT), bands=S.bands(a, R), softbands=S.bands(D(ER), RT)); rows.append(q)
    print(f"{name:26s} work {work:.3f}  moving {S.show(q['moving'])}  | shape only {S.show(q['soft'])} bands {np.round(q['softbands'], 3)}", flush=True)
r['base_bands'] = S.bands(base, R); print('base bands', np.round(r['base_bands'], 3))
if m['inside']:
    for j in range(4, 13):
        for b, ph in ((2, 1), (4, 1), (4, 4), (8, 4)):
            f = lambda n, F: S.over(S.coarse(*n[j], b, kv, ph), F[j], kext)[0]
            arm(f'near<{m["radii"][j-1]*4.727:.2f}kpc {b}x{b} p{ph}', 1 - share[:j].sum() * (1 - ph / b / b), f(near1, far1), f(nearR, farR))
for b, ph in ((2, 1), (4, 4), (4, 1)): arm(f'uniform {b}x{b} p{ph}', ph / b / b, S.coarse(*far1[0], b, kv, ph)[0], S.coarse(*farR[0], b, kv, ph)[0])
r['rows'] = rows; json.dump(r, open(S.ROOT + f'raw/sweep-{v}-{S.CROP[0]}-{S.CROP[1]}.json', 'w'))
