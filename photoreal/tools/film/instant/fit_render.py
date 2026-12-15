"""Render-in-the-loop fit of instant print colour and density to real prints.

python3 -I tools/film/instant/fit_render.py RENDER_SUMMARY [--stocks=a,b] [--calibrate=a,b]
python3 -I tools/film/instant/fit_render.py --cpu [--stocks=a,b] [--calibrate=a,b]

--cpu needs no GPU: the surrogate below stands in for the render, with
its exposure (one global meter constant over ISO) and its bias taken from
the calibration stocks, so each stock is fitted straight to its prints.

fit.py matches a neutral grey wedge. Real prints of the strongly cast
types (Impossible, early B.V.) differ over the whole image, so this pass
compares whole-image statistics of GPU renders of the Kodak scenes with
the same statistics of the reference prints (measure.py on both):

  cast_shadow / cast_mid / cast_high   median a*, b* of every pixel per L band
  tone p5 / p50 / p95                  lightness percentiles (histogram)
  range                                log10 print range

Scene content differs between the renders and the prints, so each
statistic is offset by the mean render-minus-print bias of calibration
stocks whose renders already sit with their prints. A CPU surrogate of
the same reflection chain (hd -> net density -> crosstalk, tone ->
transfer, opacifier and residual tint) on the scene pixels maps the
remaining error to parameter changes: log H balance, net-density tone
per channel and residual tint, with priors that damp each step. Edge
lightening (fogged trap edges) updates trap.loss directly. Writes the
updated parameters into fit.json; rebuild with build_stocks.py --write.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from fit import REFS, lab, part  # noqa: E402

ROOT = HERE.parents[2]
DATA = json.loads((ROOT / 'data/parts/instant.json').read_text())
SUMMARY = json.loads((HERE / 'summary.json').read_text())
FITFILE = HERE / 'fit.json'
SCENES = Path('$LAB/tmp/film-instant/scenes')
CALIBRATE = ['polaroid_600', 'polaroid_sx70_1972', 'time_zero']
BANDS = ('shadow', 'mid', 'high')


def scenes():
    meta = json.loads((SCENES / 'scenes.json').read_text())
    px = []
    for s in meta:
        if not s['name'].startswith('kodim'):
            continue
        a = np.fromfile(s['f32'], np.float32).reshape(s['height'], s['width'], 3)[::4, ::4].reshape(-1, 3)
        px.append(a)
    return np.concatenate(px).astype(float)


PIXELS = scenes()


def stock_of(sid):
    return part(sid)


def iso_of(stock):
    return float(stock.get('params', {}).get('iso') or stock.get('iso') or 100)


def surrogate(stock, p, e0, mono):
    """Whole-image statistics of the CPU reflection chain for parameters p."""
    hd = np.array(stock['hd'], float)
    k = stock['instant']
    bal, tone, res = p[:3], p[3:6], np.array([p[6], 1, p[7]])
    x = np.log10(np.maximum(PIXELS, 1e-6)) + e0
    if mono:
        y = np.log10(np.maximum(PIXELS @ [0.2126, 0.7152, 0.0722], 1e-6)) + e0
        d = np.repeat(np.interp(y, hd[:, 0], hd[:, 1])[:, None], 3, 1)
        dmin = np.repeat(hd[:, 1].min(), 3)
    else:
        d = np.stack([np.interp(x[:, c] - bal[c], hd[:, 0], hd[:, c + 1]) for c in range(3)], 1)
        dmin = hd[:, 1:].min(0)
    # Transfer at 21 °C, 15 min (the render default).
    real, tau = 900.0, np.array(k['tauS'], float)
    time = min(real, k['capS'])
    settle = 1 - np.exp(-real / k.get('driftS', 3600)) if k.get('drift') else 0
    frac = (1 - np.exp(-max(0, time - k['delayS']) / tau)) * (1 + np.array(k.get('drift', [0, 0, 0])) * settle)
    opacity = np.exp(-max(0, time - k['clearDelayS']) / k['clearS']) if k['clearS'] > 0 else 0
    d, dmin = d * frac, dmin * frac
    net = np.maximum(d - dmin, 0)
    net = np.maximum(net @ np.array(k.get('crosstalk', np.eye(3))).T, 0) * np.array(k.get('tone', [1, 1, 1])) * tone
    refl = np.array(k['white']) * 10 ** -(dmin + net) + k['flare']
    refl = (refl * (1 - opacity) + np.array(k['opacifier']) * opacity) * np.array(k.get('residual', [1, 1, 1])) * res
    frames = stock.get('print', {}).get('frames', {'white': [0.86, 0.86, 0.84]})
    border = np.array(next(iter(frames.values())))
    if border.mean() < 0.2:
        border = np.array(k['white'])
    L3 = lab(refl / border)
    return stats_of(L3)


def stats_of(L3):
    L, a, b = L3[:, 0], L3[:, 1], L3[:, 2]
    out = []
    for lo, hi in ((5, 30), (30, 65), (65, 95)):
        sel = (L >= lo) & (L < hi)
        out += [np.median(a[sel]), np.median(b[sel])] if sel.sum() > 50 else [np.nan, np.nan]
    out += list(np.percentile(L, [5, 50, 95]))
    return np.array(out)


def measured(s):
    """The same statistics from a measure.py summary entry (medians over images)."""
    out = []
    for band in BANDS:
        v = s.get('cast_' + band)
        out += v['median'] if v else [np.nan, np.nan]
    t = s['tone']['median']
    out += [t[1], t[3], t[5]]
    return np.array(out, float)


SIGMA = np.array([2, 2, 2, 2, 2.5, 2.5, 3, 3, 3], float)


def edge_lift(s):
    e = s.get('edge') or {}
    v = [e[k]['median'][0] for k in e if k.endswith('0-3') and e[k]]
    return float(np.mean(v)) if v else None


def main():
    args = dict(a.split('=', 1) for a in sys.argv[1:] if '=' in a)
    calib = args.get('--calibrate', ','.join(CALIBRATE)).split(',')
    fit = json.loads(FITFILE.read_text())
    ref = {sid: [SUMMARY[f] for f in REFS[sid] if f in SUMMARY] for sid in REFS}
    refstat = {sid: np.nanmean([measured(s) for s in v], 0) for sid, v in ref.items() if v}
    cpu = '--cpu' in sys.argv
    if cpu:
        # Meter constant: mid grey 0.18 lands at log H = log10(K/ISO); one K
        # for all stocks, set so the calibration stocks' median lightness
        # matches their prints.
        def e0_of(sid, k):
            return k - np.log10(iso_of(stock_of(sid))) - np.log10(0.18)
        p0 = np.array([0, 0, 0, 1, 1, 1, 1, 1], float)
        mono_of = {sid: len(stock_of(sid)['hd'][0]) == 2 for sid in refstat}
        grid = np.linspace(-2.0, 1.0, 61)
        miss = [np.mean([abs(surrogate(stock_of(c), p0, e0_of(c, k), mono_of[c])[7] - refstat[c][7]) for c in calib])
                for k in grid]
        K = grid[int(np.argmin(miss))]
        print('meter log10 K', round(float(K), 3))
        render = {}
        for sid in refstat:
            st = stock_of(sid)
            render[sid] = surrogate(st, p0, e0_of(sid, K), mono_of[sid])
        measured_of = lambda v: v  # noqa: E731
    else:
        render = json.loads(Path(sys.argv[1]).read_text())
        measured_of = measured
    bias = np.nanmean([measured_of(render[c]) - refstat[c] for c in calib if c in render and c in refstat], 0)
    print('bias', np.round(bias, 2).tolist())
    stocks = args.get('--stocks', '').split(',') if args.get('--stocks') else [s for s in render if s in refstat and s not in calib]
    for sid in stocks:
        if sid not in render:
            continue
        stock = stock_of(sid)
        mono = len(stock['hd'][0]) == 2
        gpu = measured_of(render[sid])
        target = refstat[sid] + bias
        p0 = np.array([0, 0, 0, 1, 1, 1, 1, 1], float)
        # Exposure offset: match the surrogate's median lightness to the render.
        grid = np.linspace(-1.5, 1.5, 61)
        e0 = grid[np.nanargmin([abs(surrogate(stock, p0, e, mono)[7] - gpu[7]) for e in grid])]
        cpu0 = surrogate(stock, p0, e0, mono)
        goal = cpu0 + np.nan_to_num(target - gpu)
        ok = ~np.isnan(goal) & ~np.isnan(cpu0)

        def residuals(p):
            r = list(((surrogate(stock, p, e0, mono) - goal) / SIGMA)[ok])
            r += list(p[:3] / (1e-3 if mono else 0.12)) + list((p[3:6] - 1) / 0.3) + list((p[6:] - 1) / 0.15)
            return np.nan_to_num(np.array(r), nan=0.0)

        lo = [-0.4, -1e-3, -0.4, 0.4, 0.4, 0.4, 0.7, 0.7]
        hi = [0.4, 1e-3, 0.4, 1.8, 1.8, 1.8, 1.3, 1.3]
        sol = least_squares(residuals, p0, bounds=(lo, hi)).x
        f = fit.setdefault(sid, {'instant': {}, 'source': ''})
        inst = f.setdefault('instant', {})
        if not mono:
            b = f.get('balance', [0, 0, 0])
            f['balance'] = [round(b[0] + sol[0], 4), 0.0, round(b[2] + sol[2], 4)]
        inst['tone'] = [round(v * t, 4) for v, t in zip(inst.get('tone', [1, 1, 1]), sol[3:6])]
        r0 = inst.get('residual', [1, 1, 1])
        inst['residual'] = [round(r0[0] * sol[6], 4), 1.0, round(r0[2] * sol[7], 4)]
        # Fogged or lightened print edges: the trap-edge development loss.
        lift_ref = np.nanmean([edge_lift(s) for s in ref[sid] if edge_lift(s) is not None] or [np.nan])
        lift_gpu = None if cpu else edge_lift(render[sid])
        if np.isfinite(lift_ref) and lift_gpu is not None:
            trap = dict(stock['instant'].get('trap') or {'um': 3000, 'loss': 0.0})
            trap['loss'] = round(float(np.clip(trap['loss'] + 0.5 * (lift_ref - lift_gpu) / 40, 0, 0.6)), 4)
            inst['trap'] = trap
        note = ' Whole-image casts, lightness histogram and edge lift matched to renders of the Kodak scenes by tools/film/instant/fit_render.py.'
        if note not in f.get('source', ''):
            f['source'] = (f.get('source', '') + note).strip()
        err = np.nan_to_num((target - gpu) / SIGMA)
        post = np.nan_to_num((surrogate(stock, sol, e0, mono) - goal) / SIGMA)
        print(f'{"":36s} after {np.round(post, 1).tolist()}')
        print(f'{sid:36s} err {np.round(err, 1).tolist()} -> bal {f.get("balance")} tone {inst["tone"]} res {inst["residual"]}'
              f' trap {inst.get("trap", {}).get("loss")}')
    FITFILE.write_text(json.dumps(fit, indent=1) + '\n')


if __name__ == '__main__':
    main()
