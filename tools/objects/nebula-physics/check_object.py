"""Does an object look like the real thing in the ways that can be measured? Prints pass / FAIL per test, returns the number failed.

  python check_object.py KIND FILE [key=value ...]
KIND  pwn wind_clean wind_broken remnant remnant_young pn_round pn_elliptical pn_bipolar hii
FILE  .npy or .npz or raw .f32 (size=W channels=C) of LINEAR light, square, object inside with a little margin. Channel order is given by
      lines=Ha,O3,...  names: Ha Hb O3 (5007) O3sum (5007+4959) N2 (6584) N2sum (6548+6584) S2 (both) He2 (4686) low (Ha + low ions)  skip (ignored)
Other keys (all optional; a test without its input is skipped): R=pc  age=kyr  v=km/s  n=per cm3 (remnants)
Python: run_checks(kind, planes, **facts) -> list of (test, value, low, high, ok, source).
Ranges live in tables/ranges.json, each with its source and tag. `need` = physics requires it; `usual` = typical, failing one of these in one object is fine."""
import json, os, sys, numpy as np; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import measure as M
def mean_radius(im, c, R): r, p = M.profile(im, c, R); return float((p * r * r).sum() / max((p * r).sum(), 1e-30))
def values(kind, planes, **f):
    main = sum(planes[k] for k in planes if k in ('Ha', 'low', 'O3', 'O3sum')) if kind in ('pwn', 'remnant', 'remnant_young') else planes.get('Hb', planes.get('Ha', planes.get('low'))); v = {k: x for k, x in M.picture(main).items()}; c, R = M.centre_radius(main); s = {k: float(p.sum()) for k, p in planes.items()}
    hb = s.get('Hb', s['Ha'] / 2.86 if 'Ha' in s else None); o3 = s.get('O3', s['O3sum'] / 1.34 if 'O3sum' in s else None); n2 = s.get('N2', s['N2sum'] * .75 if 'N2sum' in s else None); O = planes.get('O3', planes.get('O3sum')); N = planes.get('N2', planes.get('N2sum'))
    if hb and o3 is not None: v['O3_Hb'] = o3 / hb
    if hb and n2 is not None: v['N2_Ha'] = n2 / hb / 2.86
    if hb and 'S2' in s: v['S2_Ha'] = s['S2'] / hb / 2.86
    if hb and 'He2' in s: v['He2_Hb'] = s['He2'] / hb
    if O is not None and N is not None: v['N2_radius_over_O3'] = mean_radius(N, c, R) / mean_radius(O, c, R)
    if 'He2' in planes and O is not None: v['He2_radius_over_O3'] = mean_radius(planes['He2'], c, R) / mean_radius(O, c, R)
    if kind == 'remnant' and {'R', 'age', 'n'} <= f.keys(): sys.path.insert(0, HERE + '/ref'); import laws; v['radius_over_law'] = f['R'] / float(laws.snow_radius(f['age'], f['n'], f.get('E', 1.)))
    if kind == 'pwn' and {'R', 'age'} <= f.keys(): v['radius_over_law'] = f['R'] / (1.7 * f['age'] ** 1.2)
    return v
def run_checks(kind, planes, **facts):
    v = values(kind, planes, **facts); out = []
    for t in json.load(open(HERE + '/tables/ranges.json'))[kind]:
        if t['key'] in v: out.append((t['key'], v[t['key']], t['low'], t['high'], t['low'] <= v[t['key']] <= t['high'], t['level'], t['why']))
    return out
if __name__ == '__main__':
    kind, path = sys.argv[1:3]; kv = dict(a.split('=') for a in sys.argv[3:]); names = kv.pop('lines', 'Ha').split(',')
    if path.endswith('.f32'): W = int(kv.pop('size')); a = np.fromfile(path, np.float32).reshape(W, W, -1)
    else: a = np.load(path); a = a[a.files[0]] if hasattr(a, 'files') else a
    a = a[..., None] if a.ndim == 2 else a; planes = {k: a[..., i].astype(float) for i, k in enumerate(names) if k != 'skip'}; r = run_checks(kind, planes, **{k: float(x) for k, x in kv.items()}); bad = 0
    for k, x, lo, hi, ok, level, why in r: bad += (not ok) and level == 'need'; print(f"{'pass' if ok else 'FAIL' if level == 'need' else 'odd '}  {k:20s} {x:9.3f}  range {lo:g} to {hi:g}  [{level}]  {why}")
    print(f'{bad} required tests failed'); sys.exit(bad)
