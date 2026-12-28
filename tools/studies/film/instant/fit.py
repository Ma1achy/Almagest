"""Fit per-stock colour balance and print parameters to reference statistics.

python3 -I tools/studies/film/instant/fit.py   (writes tools/studies/film/instant/fit.json)

Forward model: the same reflection chain as instant.wgsl for a neutral
grey wedge at full development: hd -> net density -> crosstalk, tone ->
reflectance = white*10^-D + flare, times the residual tint, then CIELAB
relative to the stock's border white (references are normalised to their
border the same way in measure.py). Fitted, with weak priors at the
defaults:
  balance  log H shift of red and blue relative to green (mid-tone cast)
  tone     net density gain per channel (shadow cast and print range)
  residual highlight tint after the opacifier and receiver
Targets: measured neutral a*, b* in shadows / mids / highlights and the
print range log10(p99.5/p0.5). Scene-dependent statistics are not fitted.
"""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

HERE = Path(__file__).parent
ROOT = HERE.parents[3]
SUMMARY = json.loads((HERE / 'summary.json').read_text())
DATA = json.loads((ROOT / 'data/parts/instant.json').read_text())
CAT = json.loads((ROOT / 'data/parts/catalogue.json').read_text())
MEDIA = {m['id']: m for m in json.loads((ROOT / 'data/parts/media.json').read_text())}

# Stock id -> reference folders (types with no prints of their own are not fitted).
REFS = {
    'polaroid_600': ['polaroid_600'], 'polaroid_sx70_1972': ['sx70_original'],
    'polaroid_bv_color_600': ['polaroid_bv_color_600', 'polaroid_bv_color_gen2'],
    'polaroid_bv_color_itype': ['polaroid_bv_color_itype', 'polaroid_bv_color_gen2'],
    'polaroid_bv_color_sx70': ['polaroid_bv_color_sx70'],
    'polaroid_spectra': ['spectra'], 'polacolor_679': ['polaroid_679'], 'polacolor_690': ['polaroid_690'],
    'polacolor_809': ['polaroid_8x10'],
    'polaroid_go_color': ['polaroid_bv_color_600'],
    'polaroid_bv_bw': ['polaroid_bv_bw'],
    'impossible_px70_color_ff': ['impossible_early_color'],
    'impossible_px680_color_protection': ['impossible_px680_color'],
    'impossible_color_gen3': ['impossible_px70_color'],
    'impossible_px100_silver_shade': ['impossible_px100_silver_shade'],
    'impossible_px600_silver_shade': ['impossible_px600_silver_shade'],
    'instax_square': ['instax_square'], 'instax_mini_monochrome': ['instax_monochrome'],
    'fp100c': ['fp100c_positive'], 'fp3000b': ['fp3000b'], 'fp100b': ['fp100b'],
    'polacolor_669': ['polaroid_669'], 'polaroid_665': ['polaroid_665_positive'], 'polaroid_55': ['type55_positive'], 'polaroid_672': ['polaroid_672_bw'],
    # Large format (refs/film/instant/large-format/, measured into lf_* keys).
    'polaroid_52': ['lf_type52'], 'polaroid_53': ['lf_type53'], 'polaroid_54': ['lf_type54'], 'polaroid_57': ['lf_type57'],
    'polacolor_58': ['lf_type58'], 'polacolor_59': ['lf_type59'], 'polaroid_72': ['lf_type72'], 'polacolor_79': ['lf_type79'],
    'polaroid_664': ['lf_type664'], 'polaroid_667': ['lf_type667'], 'polaroid_803': ['lf_type803'], 'polaroid_804': ['lf_type804'],
    'bv_8x10_bw': ['lf_bv_8x10_bw'], 'bv_8x10_color': ['lf_bv_8x10_color'],
    'impossible_8x10_bw': ['lf_impossible_8x10_bw'], 'impossible_8x10_color': ['lf_impossible_8x10_color'],
    'polacolor_20x24': ['lf_p20x24_color'], 'polapan_20x24': ['lf_p20x24_bw'], 'polacolor_40x80': ['lf_p40x80'],
    # Existing parts (overlay fits): Time-Zero and the two Instax formats.
    'time_zero': ['time_zero'], 'instax_mini': ['instax_mini', 'lomo_instant'], 'instax_wide': ['instax_wide'],
}


SHEET = {'polaroid_600', 'polaroid_779', 'polaroid_spectra', 'polacolor_669', 'polacolor_679', 'polacolor_690', 'polacolor_809',
         'polaroid_665', 'polaroid_55', 'fp100c', 'fp3000b', 'fp100b', 'instax_mini', 'instax_wide', 'instax_square',
         'polaroid_672', 'time_zero'}


def part(sid):
    if sid in DATA['stocks']:
        return DATA['stocks'][sid]
    base = CAT.get(sid) or MEDIA[sid]
    # Fit the overlay from its unfitted chemistry so repeated runs do not compound.
    chem = {k: v for k, v in DATA['existing'][sid]['instant'].items() if k not in ('tone', 'residual')}
    return {**base, **DATA['existing'].get(sid, {}), 'instant': chem}


def lab(rgb):
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = rgb @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(np.maximum(xyz, 0)), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def wedge(stock, balance, tone, residual):
    hd = np.array(stock['hd'], float)
    k = stock['instant']
    x = np.linspace(hd[0, 0], hd[-1, 0], 400)
    if hd.shape[1] == 2:
        d = np.repeat(np.interp(x, hd[:, 0], hd[:, 1])[:, None], 3, 1)
    else:
        d = np.stack([np.interp(x - balance[c], hd[:, 0], hd[:, c + 1]) for c in range(3)], 1)
    dmin = hd[:, 1:].min(0) if hd.shape[1] == 4 else np.repeat(hd[:, 1].min(), 3)
    net = np.maximum(d - dmin, 0)
    m = np.array(k.get('crosstalk', np.eye(3)))
    net = np.maximum(net @ m.T, 0) * np.array(k.get('tone', [1, 1, 1])) * tone
    d = dmin + net
    refl = (np.array(k['white']) * 10 ** -d + k['flare']) * residual
    frames = stock.get('print', {}).get('frames', {'white': [0.86, 0.86, 0.84]})
    border = np.array(next(iter(frames.values())))
    if border.mean() < 0.2:  # black-frame stock: normalise to the white receiver instead
        border = np.array(k['white'])
    L = lab(refl / border * border.mean() / border.mean())
    Y = refl @ np.array([0.2126, 0.7152, 0.0722])
    return L, Y


def stats(stock, p):
    balance = [p[0], 0, p[1]]
    tone, residual = np.array([p[2], p[3], p[4]]), np.array([p[5], 1, p[6]])
    L, Y = wedge(stock, balance, tone, residual)
    out = []
    for lo, hi in ((5, 30), (30, 65), (65, 95)):
        sel = (L[:, 0] >= lo) & (L[:, 0] < hi)
        out.append(L[sel, 1:].mean(0) if sel.any() else np.array([0.0, 0.0]))
    return out, np.log10(Y.max() / Y.min())


def target(folders):
    vals = {'shadow': [], 'mid': [], 'high': [], 'range': []}
    for f in folders:
        s = SUMMARY.get(f)
        if not s or s['n'] < 2 or s['bordered'] < 0.4 * s['n']:
            continue
        for name in ('shadow', 'mid', 'high'):
            v = s.get('neutral_' + name)
            if v and v['n'] >= 2:
                vals[name].append((v['median'], v['n']))
        if s.get('range'):
            vals['range'].append((s['range']['median'], s['range']['n']))
    avg = lambda rows: (np.average([r[0] for r in rows], axis=0, weights=[r[1] for r in rows]), sum(r[1] for r in rows)) if rows else (None, 0)
    return {k: avg(v) for k, v in vals.items()}


def fit(sid):
    stock = part(sid)
    mono = len(stock['hd'][0]) == 2
    fixed = mono or sid not in DATA['stocks']  # catalogue curves are not reshifted
    # Datasheet curves keep their own Dmax/contrast: web scans set black points.
    sheet = sid in SHEET
    t = target(REFS[sid])
    if t['range'][0] is None:
        return None
    p0 = np.array([0, 0, 1, 1, 1, 1, 1], float)

    def residuals(p):
        casts, rng = stats(stock, p)
        r = []
        for (name, w), cast in zip((('shadow', 0.5), ('mid', 1.0), ('high', 1.0)), casts):
            v, n = t[name]
            if v is not None and n >= 3:
                r += list(w * (cast - np.array(v)) / 2.0)  # 2 ΔE units per sigma
        r.append((rng - t['range'][0]) / 0.08)
        # Priors: datasheet balance within ~0.05 log H, tone and tint near 1.
        r += list((p[:2]) / (0.001 if fixed else 0.06)) + list((p[2:5] - 1) / (0.002 if sheet else 0.25)) + list((p[5:] - 1) / 0.06)
        if mono:
            r += list((p[2:5] - p[3]) / 0.03) if not stock['instant'].get('tone') else []
        return np.array(r)

    lo = [-0.3, -0.3, 0.4, 0.4, 0.4, 0.8, 0.8]
    hi = [0.3, 0.3, 1.6, 1.6, 1.6, 1.2, 1.2]
    sol = least_squares(residuals, p0, bounds=(lo, hi))
    p = sol.x
    casts, rng = stats(stock, p)
    base_tone = np.array(stock['instant'].get('tone', [1, 1, 1]))
    n = sum(SUMMARY[f]['n'] for f in REFS[sid] if f in SUMMARY)
    res = {'instant': {'tone': [round(float(v), 4) for v in base_tone * p[2:5]],
                       'residual': [round(float(p[5]), 4), 1.0, round(float(p[6]), 4)]},
           'fitted': {'casts': [[round(float(v), 2) for v in c] for c in casts], 'range': round(float(rng), 3),
                      'target': {k: (None if v[0] is None else np.round(v[0], 2).tolist()) for k, v in t.items()}},
           'source': f"Tone, residual tint{'' if mono else ' and log H balance'} fitted to {n} reference prints "
                     f"({', '.join(REFS[sid])}; tools/studies/film/instant/summary.json) by tools/film/instant/fit.py. "
                     f"References pool fresh, expired and unknown-condition prints, so fitted tints include some aging."}
    if not fixed:
        res['balance'] = [round(float(p[0]), 4), 0.0, round(float(p[1]), 4)]
    return res


def saturation(sid, previous):
    """Chroma of renders of the Kodak scenes vs real prints, damped.

    Scene content differs, so the ratio is calibrated on two datasheet
    stocks (FP-100C, Instax Wide), and the correction is square-rooted
    and limited to ±30 % per pass. Needs render-summary.json from a
    previous render (path in INSTANT_RENDER_SUMMARY)."""
    import os
    path = os.environ.get('INSTANT_RENDER_SUMMARY')
    if not path or sid in ('fp100c', 'instax_wide'):
        return None
    R = json.loads(Path(path).read_text())
    if sid not in R:
        return None
    ref = lambda s: np.mean([SUMMARY[f]['chroma']['median'][0] for f in REFS[s] if f in SUMMARY])
    bias = np.mean([R[s]['chroma']['median'][0] / ref(s) for s in ('fp100c', 'instax_wide')])
    g = (bias * ref(sid) / R[sid]['chroma']['median'][0]) ** 0.5
    return round(float(np.clip(np.clip(g, 0.85, 1.15) * previous, 0.75, 1.15)), 4)


def main():
    out = {}
    import os
    prev = os.environ.get('INSTANT_PREVIOUS_FIT')  # fit used for the renders in INSTANT_RENDER_SUMMARY
    old = json.loads(Path(prev).read_text()) if prev else {}
    for sid in REFS:
        r = fit(sid)
        if r and len(part(sid)['hd'][0]) == 4 and sid in DATA['stocks']:
            g = saturation(sid, old.get(sid, {}).get('saturation', 1.0))
            if g:
                r['saturation'] = g
                r['source'] += f' Saturation {g} from render/print chroma (Kodak scenes, calibrated on FP-100C and Instax Wide).'
        if r:
            out[sid] = r
            f = r['fitted']
            print(f"{sid:34s} bal {r.get('balance')} tone {r['instant']['tone']} res {r['instant']['residual']} "
                  f"range {f['range']} vs {f['target']['range']}")
    (HERE / 'fit.json').write_text(json.dumps(out, indent=1) + '\n')


if __name__ == '__main__':
    main()
