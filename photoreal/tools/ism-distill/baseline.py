"""T0-baseline: S on the renderer's GPU readbacks, compared with the sim and sky references.

usage: python baseline.py DUMP_DIR [GIT_SHA]

DUMP_DIR is what tests/ism.spec.ts ('records the ISM baseline maps')
wrote under ISM_BASELINE_OUT: <name>.f32 planar float32 maps and
meta.json. Writes ism-reference/baseline-renders.json (render S) and
baseline-compare.json (z-scores against mhd256.json and sky-earth.json,
ranked). A record, not a pass/fail.
"""
import json
import os
import sys
from datetime import date

import numpy as np

import ism_stats as S
import windows as W

# Dimensionless statistics compared with the references. Pixel-unit
# lengths and per-pixel densities (S3.peak_lag, S5.v1_at_0, S6.ridge_frac,
# S6.mean_segment_px, S6.segments_per_1e4, S8.count_per_1e4,
# S8.median_r_px, S10.n_per_1e4) are recorded but not ranked: the sim
# box has no pc scale. S6.xi is ranked against the sky (reference: the
# plane) but not against the sims (reference: B).
RANKED = ['S1.sigma_s', 'S1.skew_s', 'S1.kurt_s', 'S1.tail_alpha', 'S2.slope_s', 'S2.slope_N', 'S2.aniso_s',
          'S3.slope', 'S4.s1_slope', 'S4.s2_mean', 'S4.s2_par_perp', 'S4.s1_aniso_mean', 'S5.v2_asym',
          'S5.v2_dev', 'S6.r2', 'S6.xi', 'S8.porosity', 'S8.rim_contrast', 'S10.beta']
FLOORS = (1e-3, 1e-2, 1e-1)


def load(dump):
    meta = json.load(open(os.path.join(dump, 'meta.json')))['meta']
    maps = {}
    for m in meta:
        a = np.fromfile(os.path.join(dump, m['name'] + '.f32'), np.float32).astype(np.float64)
        maps[m['name']] = (a.reshape(m['channels'], m['height'], m['width'])[0], m)
    return maps


def floor_rel(a, k=1e-3):
    pos = a[a > 0]
    return k * float(np.median(pos)) if pos.size else 1e-30


def highpass(a, sigma):
    """Divide by the Gaussian-smoothed map: removes the disc gradient, keeps texture."""
    return a / np.maximum(S.smooth(a, sigma), 1e-30)


def patches(tau, size, min_median):
    """1 kpc patches of a face-on map with dust: per-patch S1 sigma and S4 s1 slope, versus radius."""
    ny, nx = tau.shape
    rows = []
    for y in range(0, ny - size + 1, size):
        for x in range(0, nx - size + 1, size):
            p = tau[y:y + size, x:x + size]
            if np.median(p) < min_median:
                continue
            r = np.hypot(y + size / 2 - ny / 2, x + size / 2 - nx / 2)
            w = S.scattering(np.maximum(p, floor_rel(p)), J=3)
            rows.append((r, S.pdf_stats(np.maximum(p, floor_rel(p)))['sigma_s'], w['s1_slope'], float(np.mean(w['s1_aniso']))))
    if len(rows) < 4:
        return dict(n=len(rows))
    R = np.array(rows)
    out = dict(n=len(rows))
    for i, k in ((1, 'sigma_s'), (2, 's1_slope'), (3, 's1_aniso')):
        c = np.polyfit(R[:, 0], R[:, i], 1)
        out[f'{k}_scatter_after_R'] = float((R[:, i] - np.polyval(c, R[:, 0])).std())
    return out


def renders(maps):
    out = dict(external={}, inside={}, earth={})
    for name, (a, m) in maps.items():
        if m['scene'] == 'spiral' and m['pose'].startswith(('faceon', 'edgeon')):
            if m['stage'] == 'emissionNoDust':
                continue
            f = floor_rel(a)
            rec = dict(stage=m['stage'], pcPerPx=m['pcPerPx'], median=float(np.median(a)))
            if m['pose'].startswith('faceon_10pc'):
                med = float(np.median(a[a > 0]))
                rec['gap_frac'] = float((a < 0.1 * med).mean())
                rec['zero_frac'] = float((a <= 0).mean())
                # Floors 1e-3 .. 1e-1 of the median before logs: rank only what does not move.
                byfloor = []
                for k in FLOORS:
                    hp = highpass(np.maximum(a, k * med), 50)
                    v = S.s_vector(hp, apodise=True)
                    l = np.log(hp)
                    v['S1.p_width'] = float(0.5 * (np.percentile(l, 84) - np.percentile(l, 16)))
                    byfloor.append(v)
                rec['S_highpass500pc'] = byfloor[0]
                rec['floor_spread'] = {key: float(max(v[key] for v in byfloor) - min(v[key] for v in byfloor))
                                       for key in byfloor[0] if all(np.isfinite(v[key]) for v in byfloor)}
            if m['pose'] == 'faceon_25pc' and m['stage'] == 'tauV':
                rec['stationarity_1kpc'] = patches(a, 40, 0.05)
                ys, xs = np.nonzero(a > 0.05)
                rec['dusty_area_kpc2'] = float(ys.size * (m['pcPerPx'] / 1000) ** 2)
            if m['pose'] == 'edgeon_25pc':
                z = (np.arange(a.shape[0]) + 0.5 - a.shape[0] / 2) * m['pcPerPx']
                core = a[:, a.shape[1] // 4: 3 * a.shape[1] // 4]
                v = S.vertical_profile(core, z)
                rec['vertical'] = dict(h_pc=v['h'], frac_beyond_3h=v['frac_beyond_3h'])
            out['external'].setdefault(m['pose'], {})[m['stage']] = rec
        elif m['scene'] == 'spiral' and m['pose'].startswith('inside'):
            a = np.maximum(a, floor_rel(a))
            out['inside'][m['pose']] = dict(median=float(np.median(a)), S_detrended=S.s_vector(S.detrend_rows(a)))
        elif m['scene'] == 'milky-way-like':
            w = next(x for x in W.windows() if x['name'] == m['pose'])
            out['earth_zero_frac'] = out.get('earth_zero_frac', {})
            out['earth_zero_frac'][f"{m['pose']}_{m['stage']}"] = float((a <= 0).mean())
            img = S.smooth(a, W.beam_sigma_px())
            rec = W.window_stats(img, w, floor=1e-4 if m['stage'] == 'tauV' else floor_rel(img))
            out['earth'].setdefault(m['pose'], {})[m['stage']] = rec
    for pose, d in out['external'].items():
        if 'tauV' in d and 'lineHa' in d:
            t = maps[f'{pose}_tauV'][0]
            h = maps[f'{pose}_lineHa'][0]
            d['S11_tau_ha_corr'] = S.scale_correlation(np.maximum(t, floor_rel(t)), np.maximum(h, floor_rel(h)),
                                                       scales=(1, 2, 4, 8, 16, 32))
    return out


def z(v, mu, sd):
    if v is None or mu is None or sd is None or not np.isfinite(v) or sd <= 0:
        return None
    return (v - mu) / sd


def compare(r, sims, sky):
    rows = []
    # (a) External disc, 10 pc patches (texture only) against the stationary MHD boxes.
    proj = [a for b in sims['boxes'] for a in b['axes']]
    for k in RANKED:
        if k == 'S6.xi':
            continue
        ref = np.array([p[k] if k != 'S6.xi' else p.get('S6.xi_B') for p in proj], dtype=object)
        ref = np.array([x for x in ref if x is not None], np.float64)
        ref = ref[np.isfinite(ref)]
        recs = [d['tauV'] for p, d in r['external'].items() if p.startswith('faceon_10pc')]
        vals = [x['S_highpass500pc'].get(k) for x in recs]
        vals = [v for v in vals if v is not None and np.isfinite(v)]
        if not vals or ref.size < 2:
            continue
        mu, sd = float(ref.mean()), float(ref.std(ddof=1))
        spread = max(x['floor_spread'].get(k, np.inf) for x in recs)
        rows.append(dict(ref='sim MHD_256 (9 projections)', stat=k, render=float(np.median(vals)), ref_mean=mu, ref_sd=sd,
                         z=z(float(np.median(vals)), mu, sd), floor_spread=spread,
                         ranked=bool(spread < 0.5 * sd or spread < 0.25 * abs(float(np.median(vals)) - mu))))
    # (b) Earth view: windows on the Milky Way stand-in against Planck / Finkbeiner.
    for tag, key in (('tauV', 'dust_tauV'), ('lineHa', 'halpha')):
        skyw = {w['window']: w for w in sky[key]}
        for band in ('low', 'mid'):
            names = [n for n in skyw if n.endswith(band)]
            for k in RANKED + ['median', 'cosecant']:
                def get(rec):
                    if rec['S_detrended'] is None:
                        return None
                    if k == 'median':
                        return np.log(rec['median']) if tag == 'tauV' else None
                    if k == 'cosecant':
                        return rec['profile']['log_slope_per_deg']
                    return rec['S_detrended'].get(k)
                ref = np.array([get(skyw[n]) for n in names], dtype=object)
                ref = np.array([x for x in ref if x is not None and np.isfinite(x)], np.float64)
                vals = [get(r['earth'][n][tag]) for n in names if n in r['earth'] and tag in r['earth'][n]]
                vals = [v for v in vals if v is not None and np.isfinite(v)]
                if not vals or ref.size < 2:
                    continue
                k_n = len(vals)
                stat = {'median': 'ln median tau_V', 'cosecant': 'd ln median / d|b| (per deg)'}.get(k, k)
                mu, sd = float(ref.mean()), float(ref.std(ddof=1))
                # The render line tap is unattenuated and the sky map is not: record, do not rank.
                rows.append(dict(ref=f'sky {tag} |b| {band} ({ref.size} windows; render {k_n})', stat=stat, render=float(np.median(vals)),
                                 ref_mean=mu, ref_sd=sd, z=z(float(np.median(vals)), mu, sd), ranked=tag == 'tauV'))
    rows.sort(key=lambda x: (not x['ranked'], -abs(x['z']) if x['z'] is not None else 0))
    return rows


def main():
    dump = sys.argv[1]
    sha = sys.argv[2] if len(sys.argv) > 2 else None
    maps = load(dump)
    r = renders(maps)
    sims = json.load(open(os.path.join(W.REF, 'mhd256.json')))
    sky = json.load(open(os.path.join(W.REF, 'sky-earth.json')))
    prov = dict(renderer_commit=sha, computed=str(date.today()),
                poses='tests/ism-poses.ts; spiral = preset spiral seed 628; Earth = MILKY_WAY_LIKE stand-in on preset barred',
                readback='renderSceneLinearB64 stages tauVColumn (tau_V, ray termination off), lineHa, emissionNoDust (GPU readback, no CPU proxy)',
                code='tools/ism-distill/baseline.py')
    with open(os.path.join(W.REF, 'baseline-renders.json'), 'w') as f:
        json.dump(S.to_jsonable(dict(provenance=prov, **r)), f, indent=1)
        f.write('\n')
    rows = compare(r, sims, sky)
    with open(os.path.join(W.REF, 'baseline-compare.json'), 'w') as f:
        json.dump(S.to_jsonable(dict(provenance=dict(prov, method='z = (median render value over poses - ref mean) / ref sd; ranked: sim rows whose value moves across log floors 1e-3..1e-1 of the median by < 0.5 sd or < 0.25 of the offset, and sky tau_V rows; lineHa rows are recorded only (unattenuated render tap against observed H-alpha); sd is the scatter across projections (sims) or across the 12 windows of a latitude band (sky); detrended maps; ranked by |z|'), rows=rows)), f, indent=1)
        f.write('\n')
    for x in rows:
        print(f"{'R' if x['ranked'] else '-'} {x['ref']:<44} {x['stat']:<30} render {x['render']:9.3f}  ref {x['ref_mean']:9.3f} ± {x['ref_sd']:.3f}  z {x['z'] if x['z'] is None else round(x['z'], 1)}")


if __name__ == '__main__':
    main()
