"""curve.py <id> ...: march time against error, whole native frames, truth = every ray at 1/16 step. Settled = mean of the phases; moving = one frame.
'through': mean of exp(-tau_V) over the truth's, by tile opacity (thin, middle, thick third): does a setting let too much light pass?"""
import sys, json, re, os, numpy as np, study as S
CURVE = lambda id: re.sub('_(star|place)', '_curve', id)
def borrow(id, arm, exposed):
    """The truth of the same view's curve run, its levels moved to this run's exposure: per channel, the median level of this run where the other shows each level, on settings that differ little."""
    Q = S.ROOT + 'planes/rate-' + CURVE(id); g = lambda n: np.fromfile(f'{Q}-{n}.rgba', 'u1').reshape(S.H, S.W, 4)[..., :3]
    X = g('fine-mean'); a = g(arm); out = np.zeros(X.shape, 'f4')
    for c in range(3):
        n = np.bincount(a[..., c].ravel(), minlength=256); m = np.bincount(a[..., c].ravel(), exposed[..., c].ravel(), 256) / np.maximum(n, 1); k = np.flatnonzero(n > 200)
        out[..., c] = np.interp(np.arange(256), k, np.maximum.accumulate(m[k]))[X[..., c]]
    return out
for id in sys.argv[1:] if __name__ == '__main__' else []:
    P = S.ROOT + 'planes/rate-' + id; out = []
    if os.path.exists(P + '.json'): J = json.load(open(P + '.json'))
    else: J = {'ms': {n: [float(m)] for n, m in re.findall(id + r' (\S+) median ms (\S+)', open(S.ROOT + 'raw/timing-star.log').read())}}; J['arms'] = J['ms']
    rgb = lambda n: np.fromfile(f'{P}-{n}.rgba', 'u1').reshape(S.H, S.W, 4)[..., :3].astype('f4'); lite = lambda n: np.fromfile(f'{P}-{n}-mean.f32', 'f4').reshape(S.h, S.w, 4)[..., 1:]; tr = lambda n: np.fromfile(f'{P}-{n}-trans.f32', 'f4').reshape(S.h, S.w)
    b = lambda a: a[:928, :1504].reshape(58, 16, 94, 16, -1).mean((1, 3, 4)); own = os.path.exists(P + '-fine-trans.f32'); far = P; X = rgb('fine-mean') if os.path.exists(P + '-fine-mean.rgba') else borrow(id, 'whole_x2-mean', rgb(('expo' if 'expo' in J['arms'] else 'whole_s0.5_x2') + '-mean'))
    if not own: P = S.ROOT + 'planes/rate-' + CURVE(id)
    L, T = lite('fine'), tr('fine'); P = far; q = np.quantile(b(T), [1 / 3, 2 / 3]); part = np.digitize(b(T), q)
    print(id, 'fine mean through', T.mean().round(4))
    for n in J['arms']:
        if n == 'fine': continue
        A, O, M, t = rgb(n + '-mean'), rgb(n + '-one'), lite(n), tr(n); ms = sorted(J['ms'].get(n, [0])); e = b(M) / b(L) - 1; r = dict(name=n, ms=ms[len(ms) // 2], still=S.score(A, X), moving=S.score(O, X), texture=[float(x) for x in S.bands(A, X)], light=float(M.mean() / L.mean() - 1), block32=float(np.sqrt((e ** 2).mean())), through=[float(b(t)[part == k].mean() / b(T)[part == k].mean()) for k in (2, 1, 0)]); out.append(r)
        print(f"  {n:22s} {r['ms']:6.0f} ms | still {S.show(r['still'])} | moving {S.show(r['moving'])} | texture {np.round(r['texture'], 2)} | light {100*r['light']:+.2f}% block32 {100*r['block32']:.1f}% | through {np.round(r['through'], 3)}", flush=True)
    json.dump(out, open(f'{S.ROOT}raw/curve-{id}.json', 'w'))
