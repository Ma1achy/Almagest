"""Generate data/parts/instant.json stocks from datasheet curves and fits.

python3 -I tools/film/instant/build_stocks.py "$LAB/refs/film/instant-research/curves.json" [--write]

CURVES.json: research digitisation (not committed; provenance per entry is
copied into each stock's source). Everything here is data for the one
diffusion-transfer model: no stock gets its own code path.

Speed anchor: H(D=0.75 green) = 6.3/ISO lux s, the value the Fujifilm
sheets with absolute axes give (6.0-6.6) and which reproduces Instax Mini
at ISO 800 and FP-100C at ISO 100 to 0.02 log H.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
CAT = json.loads((ROOT / 'data/parts/catalogue.json').read_text())
INSTANT = ROOT / 'data/parts/instant.json'
FIT = json.loads((Path(__file__).parent / 'fit.json').read_text()) if (Path(__file__).parent / 'fit.json').exists() else {}

# Proxies for spectral sensitivity where the sheet's own was not digitised.
SPECTRAL_COLOUR = CAT['instax_mini']['logSensitivity']
SPECTRAL_MONO = CAT['sx70_bw']['logSensitivity']
RESEARCH = ' Research notes and digitised curves: $LAB/refs/film/instant-research/.'
NOISE = {'rms': [13, 12, 14], 'halo': [0, 0, 0], 'mtf50': [28, 30, 26]}

# Chemistry families: CHEMISTRY.md §4.9 (refs/film/instant/CHEMISTRY.md).
# One closed-form model (parameters.ts development()); the families differ
# only in these numbers. tauS: dye transfer time constants (C, M, Y; s at
# 21 °C), delayS onset, clockS the pH-clock scale a0, dyeEa / timingEa
# (J/mol; ΔE = timingEa - dyeEa > 0 cuts the slowest dye short when hot),
# clearing: the opacifier veil (reflection density per channel, sigmoid
# half-times, k 2.4, fast clearing-layer share), opacifierOD / MinOD / S:
# opacifier transmission density over time for fog at ejection. Peel-apart
# has no veil and no timing layer (timingEa = dyeEa); pullS is the time
# its H&D curve was measured at. Values marked [INF] in the spec are
# inference; τ ratios of B.V./Impossible are confounded with the veil.
POLAROID_WHITE = [0.86, 0.86, 0.84]
CORP_RATIO, VEILED_RATIO = [1.3, 1.15, 1.0], [2.5, 2.3, 1.0]
tau_of = lambda base, ratio: [round(base * r, 2) for r in ratio]
FAMILIES = {
    # Polaroid Corp integral (600, 779, Spectra, Time-Zero): ~3 min; clearing
    # layer drops red veil below 0.35 within 10 s (US 4,367,277).
    'corp_integral': dict(tauS=tau_of(45, CORP_RATIO), delayS=4, clockS=120, dyeEa=40000, timingEa=59000,
                          clearing={'od': [0.55, 0.3, 0.25], 'halfS': [150, 120, 100], 'k': 2.4, 'fast': 0.5, 'fastS': 5},
                          opacifierOD=6.6, opacifierMinOD=1.5, opacifierS=156,
                          white=[0.85, 0.85, 0.85], flare=0.004, trap={'um': 3000, 'loss': 0.065}, heatFog=0.002),
    # SX-70 Land film (1972): teal veil, no clearing layer, 10 min.
    'sx70_1972': dict(tauS=tau_of(150, CORP_RATIO), delayS=4, clockS=300, dyeEa=40000, timingEa=59000,
                      clearing={'od': [0.6, 0.3, 0.25], 'halfS': [60, 40, 30], 'k': 2.4},
                      opacifierOD=6.6, opacifierMinOD=1.5, opacifierS=156,
                      white=[0.85, 0.85, 0.85], flare=0.004, trap={'um': 3000, 'loss': 0.065}, heatFog=0.002),
    # Polaroid B.V. 2017+: teal veil (Originals ~2017), 10-15 min. Opacifier
    # thinner and faster than Corp's [INF].
    'bv_integral': dict(tauS=tau_of(120, [2.2, 2.1, 1.0]), delayS=45, clockS=600, dyeEa=45000, timingEa=64000,
                        clearing={'od': [1.1, 0.56, 0.42], 'halfS': [400, 280, 200], 'k': 2.4},
                        opacifierOD=6.3, opacifierMinOD=1.5, opacifierS=120,
                        white=[0.84, 0.84, 0.83], flare=0.005, trap={'um': 3500, 'loss': 0.08}, heatFog=0.004),
    # Impossible 2010-11 (PX 70 First Flush): days to settle; weak opacifier
    # (O0 ≈ 3) that needs shielding; veil amplitude and half-times [INF].
    'impossible_early': dict(tauS=tau_of(900, VEILED_RATIO), delayS=120, clockS=5000, dyeEa=45000, timingEa=64000,
                             clearing={'od': [1.2, 1.3, 0.7], 'halfS': [1200, 900, 450], 'k': 2.4},
                             opacifierOD=3.0, opacifierMinOD=1.0, opacifierS=600,
                             white=[0.82, 0.82, 0.79], flare=0.006, trap={'um': 4500, 'loss': 0.12}, heatFog=0.006),
    # Impossible 2012-16 (PX 680, Color 3.0): blue-violet veil measured on PX 680.
    'impossible_late': dict(tauS=tau_of(350, VEILED_RATIO), delayS=65, clockS=1500, dyeEa=45000, timingEa=64000,
                            clearing={'od': [1.45, 1.68, 0.9], 'halfS': [405, 285, 135], 'k': 2.4},
                            opacifierOD=5.6, opacifierMinOD=1.5, opacifierS=300,
                            white=[0.84, 0.84, 0.82], flare=0.005, trap={'um': 4000, 'loss': 0.1}, heatFog=0.005),
    # Fujifilm Instax: carbon behind a TiO2 layer, so no visible veil; cyan
    # arrives first (C:M:Y 1 : 1.2 : 2.3, two development videos).
    'instax': dict(tauS=tau_of(65, [1.0, 1.2, 2.3]), delayS=5, clockS=300, dyeEa=43000, timingEa=60000,
                   opacifierOD=7, opacifierMinOD=7, white=[0.87, 0.87, 0.86], flare=0.004,
                   trap={'um': 2000, 'loss': 0.04}, heatFog=0.002),
    # Peel-apart colour: Polacolor E_d 34 kJ/mol (§3.3); cyan slowest.
    'peel': dict(tauS=tau_of(25, [1.3, 1.1, 1.0]), delayS=3, clockS=200, dyeEa=34000, timingEa=34000, pullS=60,
                 opacifierOD=9, white=[0.88, 0.88, 0.87], flare=0.003, heatFog=0.003),
    'peel_bw': dict(tauS=[7, 7, 7], delayS=2, clockS=120, dyeEa=45000, timingEa=45000, pullS=30,
                    opacifierOD=9, white=[0.88, 0.88, 0.87], flare=0.003, heatFog=0.003),
}
# Peel-apart B&W: τ, E_d (§3.3) and the maker's pull at 21 °C [pull times: data sheets as remembered; estimates].
BW_PULL = {'polaroid_55': {'pullS': 20, 'dyeEa': 60000, 'timingEa': 60000},
           'polaroid_665': {'pullS': 30, 'dyeEa': 43000, 'timingEa': 43000},
           'polaroid_672': {'pullS': 45},
           'fp3000b': {'tauS': [5, 5, 5], 'pullS': 15, 'dyeEa': 37000, 'timingEa': 37000},
           'fp100b': {'tauS': [11, 11, 11], 'pullS': 30, 'dyeEa': 40000, 'timingEa': 40000}}
# Dye transfer blur b (µm) of MTF [1+(2πfb)²]^-0.77 (CHEMISTRY.md §4.7): 83 µm fits
# the T-600 sheet (MTF50 2.45 lp/mm); other families scale by resolving power [INF].
TRANSFER_UM = {'corp_integral': 83, 'sx70_1972': 83, 'bv_integral': 83, 'impossible_early': 83, 'impossible_late': 83,
               'instax': 50, 'peel': 58, 'peel_bw': 33}
# B&W integral (B.V. B&W, Duochrome, Impossible silver): blue-grey veil [INF].
MONO_INTEGRAL = dict(tauS=[150, 150, 150], delayS=20, clockS=600,
                     clearing={'od': [0.6, 0.5, 0.4], 'halfS': [200, 200, 200], 'k': 2.4})
SPREAD = {  # default pod-spread texture (multiplied by the user's spread strength and per-defect controls)
    # Estimates: pressure lines across the spread, reagent blob at the trap,
    # mottle, and pull = streak gain per |ln pull speed| on peel-apart.
    'integral': {'streak': 0.02, 'rollerMm': 19.0, 'roller': 0.0, 'spots': 0, 'unspread': [0.10, 0.09, 0.08],
                 'pressure': 0.2, 'blob': 0.15},
    'impossible': {'streak': 0.05, 'shortfall': 0.06, 'rollerMm': 19.0, 'roller': 0.15, 'spots': 1, 'bubbles': 1,
                   'crystals': 1, 'unspread': [0.14, 0.12, 0.10], 'pressure': 0.4, 'blob': 0.5, 'mottle': 0.08},
    'peel': {'streak': 0.03, 'rollerMm': 0, 'unspread': [0.9, 0.9, 0.88], 'pressure': 0.15, 'pull': 0.04},
}
AGING = {  # per year past expiry (directions from chemistry.md §6; speed log H, opacifier OD, bloom fraction: estimates)
    'corp': {'fade': [0.05, 0.02, 0.01], 'fog': 0.01, 'shortfall': 0.03, 'stain': [0.0, 0.01, 0.03], 'contrast': 0.03,
             'speed': [0.012, 0.01, 0.008], 'mottle': 0.01, 'opacifier': 0.1, 'bloom': 0.02},
    'bv': {'fade': [0.08, 0.03, 0.02], 'fog': 0.015, 'shortfall': 0.05, 'stain': [0.0, 0.012, 0.035], 'contrast': 0.05,
           'speed': [0.018, 0.015, 0.012], 'mottle': 0.015, 'opacifier': 0.15, 'bloom': 0.03},
    'instax': {'fade': [0.02, 0.03, 0.02], 'fog': 0.01, 'shortfall': 0.01, 'stain': [0.0, 0.0, 0.015], 'contrast': 0.02,
               'speed': [0.005, 0.005, 0.005], 'mottle': 0.004, 'opacifier': 0.05, 'bloom': 0.01},
    'peel': {'fade': [0.03, 0.02, 0.02], 'fog': 0.01, 'shortfall': 0.02, 'stain': [0.0, 0.005, 0.02], 'contrast': 0.03,
             'speed': [0.01, 0.01, 0.01], 'mottle': 0.008, 'bloom': 0.02},
}
SX = {'sizeMm': [88.9, 107.9], 'offsetMm': [0, -8.9], 'texture': 0.012}
BV = {'sizeMm': [88, 107], 'offsetMm': [0, -8.5], 'texture': 0.012}
# Peel-apart and 8×10 sheets lie landscape, as their camera gates do.
PRINT = {
    'sx70': SX, 'bv': BV,
    'spectra': {'sizeMm': [102, 105], 'offsetMm': [0, -7], 'texture': 0.012},
    'go': {'sizeMm': [53.9, 66.6], 'offsetMm': [0, -5.2], 'texture': 0.012},
    'pack': {'sizeMm': [108, 83], 'offsetMm': [0, 0], 'texture': 0.02, 'raggedMm': 0.8, 'edge': [0.25, 0.22, 0.2]},
    'four5': {'sizeMm': [127, 102], 'offsetMm': [0, 0], 'texture': 0.02, 'raggedMm': 1.0, 'edge': [0.25, 0.22, 0.2]},
    'eight10': {'sizeMm': [254, 203], 'offsetMm': [0, 0], 'texture': 0.02},
    # 4×5 pack (550 holder): image 89×117 mm; sheet size estimated.
    'four5pack': {'sizeMm': [140, 108], 'offsetMm': [-4, 0], 'texture': 0.02, 'raggedMm': 1.0, 'edge': [0.25, 0.22, 0.2]},
    # Impossible / B.V. integral 8×10: 325×215 mm sheet, 241×190 mm image; the
    # trap end is longer than the pod end (split estimated, 59 / 25 mm).
    'eight10int': {'sizeMm': [325, 215], 'offsetMm': [-17, 0], 'texture': 0.012},
    # 20×24: ≈508×610 mm image on a ≈560 mm wide sheet with a long pod end (estimates).
    'p20x24': {'sizeMm': [740, 560], 'offsetMm': [-45, 0], 'texture': 0.02, 'raggedMm': 6, 'edge': [0.3, 0.27, 0.22]},
    'p40x80': {'sizeMm': [2130, 1100], 'offsetMm': [-30, 0], 'texture': 0.02, 'raggedMm': 12, 'edge': [0.3, 0.27, 0.22]},
    'mini': {'sizeMm': [54, 86], 'offsetMm': [0, -5.5], 'texture': 0.006},
    'wide': {'sizeMm': [108, 86], 'offsetMm': [0, -5], 'texture': 0.006},
    'square': {'sizeMm': [72, 86], 'offsetMm': [0, -5], 'texture': 0.006},
}
WHITE, BLACK = [0.86, 0.86, 0.84], [0.035, 0.035, 0.035]
INTEGRAL = ('corp_integral', 'sx70_1972', 'bv_integral', 'impossible_early', 'impossible_late')
CORP_YIELD = [0.0, 0.0, 0.0]  # set in main() by corp_yield()


def clock_fraction(k, temp_c, t=math.inf):
    """parameters.ts developAt() at h = 1 without the yield: transfer per dye."""
    r = lambda ea: math.exp(ea / 8.314 * (1 / 294.15 - 1 / (temp_c + 273.15)))
    kd, a = r(k['dyeEa']), k['clockS'] / r(k['timingEa'])
    ref = k['clockS'] * (math.atan(k['pullS'] / k['clockS']) if 'pullS' in k else math.pi / 2)
    theta = a * (math.atan(t / a) if math.isfinite(t) else math.pi / 2)
    u = max(0.0, kd * theta - k['delayS'])
    return [(1 - math.exp(-u / tau)) / (1 - math.exp(-max(1e-6, ref - k['delayS']) / tau)) for tau in k['tauS']]


def corp_yield(c600):
    """Residual per-°C Dmax yield of the 600 sheet after the pH clock's own
    hot/cold change (fitted jointly, so the clock is not counted twice)."""
    cond = c600['conditions']
    k = FAMILIES['corp_integral']
    out = []
    for i, ch in enumerate('rgb'):
        dmax = {tc: float(resample(cond[name][ch])[1].max())
                for name, tc in (('cold_55F', 12.8), ('normal_21C', 21.1), ('hot_95F', 35.0))}
        t = np.array([12.8 - 21.1, 35.0 - 21.1])
        resid = np.array([dmax[tc] / dmax[21.1] / clock_fraction(k, tc)[i] * clock_fraction(k, 21.1)[i] - 1
                          for tc in (12.8, 35.0)])
        out.append(round(float(np.dot(t, resid) / np.dot(t, t)), 5))
    return out
NOTCHES = {}  # edge notches per negative: none measured in the refs
# Type 55 P/N edge code: two rows of punched holes along one short edge,
# measured on refs type55_negative/flickr_49680572182 and flickr_4766813547
# (image gate 89 mm = 1080 px): pitch 29 px = 2.4 mm, hole 18 px = 1.5 mm,
# rows 26 px = 2.15 mm apart, outer row 0.75 mm in, running 3 on / 1 off;
# the inner row holds about half its slots (19 of 37). Which short edge it
# sits on relative to the tab is not known from the scans.
CODES = {'polaroid_55_negative': {'edge': 'right', 'pitchMm': 2.4, 'diaMm': 1.5, 'insetMm': 0.75,
                                  'rowGapMm': 2.15, 'rows': 2, 'fill': 0.5}}
GOLD, SILVER = [0.55, 0.42, 0.18], [0.6, 0.61, 0.62]


def resample(points, lo=None, hi=None, step=0.1):
    pts = sorted((float(x), float(y)) for x, y in points)
    xs = np.array([p[0] for p in pts]); ys = np.array([p[1] for p in pts])
    lo = xs[0] if lo is None else lo; hi = xs[-1] if hi is None else hi
    grid = np.round(np.arange(lo, hi + 1e-9, step), 4)
    return grid, np.interp(grid, xs, ys)


def x_at(grid, d, target):
    """log H where a (monotone falling or rising) curve crosses target."""
    for i in range(len(grid) - 1):
        a, b = d[i], d[i + 1]
        if (a - target) * (b - target) <= 0 and a != b:
            return grid[i] + (target - a) / (b - a) * (grid[i + 1] - grid[i])
    raise ValueError('curve never reaches D=%.2f' % target)


def hd_table(ch, iso, absolute=False, stretch=1.0, shift=(0, 0, 0)):
    """Rows [logH, r, g, b] or [logH, D] anchored to the ISO speed."""
    keys = ['r', 'g', 'b'] if 'r' in ch else ['mono']
    lo = max(min(p[0] for p in ch[k]) for k in keys)
    hi = min(max(p[0] for p in ch[k]) for k in keys)
    cols = {k: resample(ch[k], lo, hi)[1] for k in keys}
    grid = resample(ch[keys[0]], lo, hi)[0]
    ref = cols.get('g', cols.get('mono'))
    x0 = x_at(grid, ref, 0.75)
    target = math.log10(6.3 / iso)
    offset = 0.0 if absolute else target - x0
    rows = []
    for i, x in enumerate(grid):
        X = target + (x + offset - target) * stretch
        rows.append([round(float(X), 4)] + [round(float(np.interp(x - shift[j] / stretch if len(keys) == 3 else x,
                                                                       grid, cols[k])), 4)
                                           for j, k in enumerate(keys)])
    # Flat extensions so exposure outside the sheet clamps to Dmax / Dmin.
    first, last = rows[0], rows[-1]
    rows = [[round(first[0] - 1.5, 4)] + first[1:]] + rows + [[round(last[0] + 1.5, 4)] + last[1:]]
    return rows


def medium(sid, label, hd, mono, iso, chem, source, meta, impl='instant_diffusion_transfer', spectral=None,
           p=0.8, print_=None, spread=None, aging=None, extra=None):
    k = json.loads(json.dumps(FAMILIES[chem]))
    if mono and chem in INTEGRAL:
        k.update(json.loads(json.dumps(MONO_INTEGRAL)))
    k['transferUm'] = TRANSFER_UM[chem]
    # Temperature: the pH clock (ΔE) carries the hot/cold Dmax change. Only
    # Corp film has its own hot/cold curves, so only it gets a residual
    # per-channel yield, fitted jointly with the clock (corp_yield()).
    k['storageEa'] = 52000  # J/mol, estimated Q10 of 2 near 21 °C
    k['tempYield'] = list(CORP_YIELD) if chem in ('corp_integral', 'sx70_1972') else [0.0, 0.0, 0.0]
    k['tempShift'] = list(TEMP['shift'])
    if chem in ('bv_integral', 'impossible_early', 'impossible_late'):
        # Current Polaroid guidance: cold prints come out lighter and blue
        # (slower), hot prints pink/yellow-red. Shift magnitude from the 600 sheet.
        k['tempShift'] = [round(abs(v), 5) for v in TEMP['shift']]
    if chem == 'peel':
        # Polacolor ID UV / Viva sheets: ISO 50 at 13 °C to 200 at 35 °C with
        # the time compensated, 0.027 log H per °C (CHEMISTRY.md §0.5).
        k['tempShift'] = [-0.027] * 3
    if mono:  # one silver or dye record: the mean of the colour layers' behaviour
        k['tempYield'] = [round(float(np.mean(k['tempYield'])), 5)] * 3
        k['tempShift'] = [round(float(np.mean(k['tempShift'])), 5)] * 3
    if spread: k['spread'] = spread
    if aging: k['aging'] = aging
    if extra: k.update(extra)
    fit = FIT.get(sid, {})
    k.update(fit.get('instant', {}))
    if fit.get('saturation') and not mono:
        # Net-density saturation that keeps neutrals: g I + (1-g)/3 J, composed with any crosstalk.
        g = fit['saturation']
        sat = g * np.eye(3) + (1 - g) / 3
        k['crosstalk'] = np.round(sat @ np.array(k.get('crosstalk', np.eye(3))), 4).tolist()
    if fit.get('balance') and not mono:
        hd = [[r[0]] + [round(float(np.interp(r[0] - fit['balance'][j], [q[0] for q in hd], [q[j + 1] for q in hd])), 4)
                        for j in range(3)] for r in hd]
    if fit.get('source'): source += ' ' + fit['source']
    entry = {'id': sid, 'label': label, 'version': 1, 'kind': 'medium', 'impl': impl,
             'in': 'PhotonExposure', 'out': 'Density', 'source': source,
             'params': {'iso': iso, 'kelvin': 5500, 'p': p, 'criticalS': 1, **NOISE},
             'hdIlluminant': 'reference', 'hd': hd,
             'logSensitivity': spectral or (SPECTRAL_MONO if mono else SPECTRAL_COLOUR),
             **meta, 'instant': k}
    entry['source'] += RESEARCH
    if print_: entry['print'] = print_
    return entry


def temp_model(c600):
    """Per-°C log H shift and Dmax yield from the 55/70/95 °F 600 curves."""
    cond = c600['conditions']
    out = {'shift': [], 'yield': []}
    for k in 'rgb':
        g = {}
        for name, tc in (('cold_55F', 12.8), ('normal_21C', 21.1), ('hot_95F', 35.0)):
            grid, d = resample(cond[name][k])
            g[tc] = (x_at(grid, d, 1.0), float(d.max()))
        (xc, dc), (xn, dn), (xh, dh) = g[12.8], g[21.1], g[35.0]
        # Least squares through the three points about 21 °C.
        t = np.array([12.8 - 21.1, 0, 35.0 - 21.1])
        out['shift'].append(round(float(np.dot(t, [xc - xn, 0, xh - xn]) / np.dot(t, t)), 5))
        out['yield'].append(round(float(np.dot(t, [dc / dn - 1, 0, dh / dn - 1]) / np.dot(t, t)), 5))
    return out


def main():
    curves = json.loads(Path(sys.argv[1]).read_text())
    lf = Path(sys.argv[1]).with_name('curves-lf.json')  # large-format sheets (large-format.md)
    if lf.exists():
        for k, v in json.loads(lf.read_text()).items():
            if not k.startswith('_'):  # 'same_as' entries alias an existing sheet's curve
                curves[k] = {**curves[v['same_as']], 'source': v.get('source', '')} if 'same_as' in v else v
    global TEMP
    TEMP = temp_model(curves['polaroid_600_corp'])
    CORP_YIELD[:] = corp_yield(curves['polaroid_600_corp'])
    src = lambda key: f"{curves[key].get('source', '')} ({curves[key].get('obtained', curves[key].get('method', ''))[:160]})"
    c = lambda key: curves[key]['channels']
    stocks = {}

    def add(entry):
        stocks[entry['id']] = entry

    integral = SPREAD['integral']
    meta = lambda maker, era, fmt, typ, frames, cams, frame='white': {
        'maker': maker, 'era': era, 'format': fmt, 'type': typ, 'frame': frame, 'cameras': cams}
    pr = lambda key, frames: {**PRINT[key], 'frames': frames}
    temp_note = ' Temperature: per-°C log H shift and dye yield fitted to the 55/70/95 °F curves of the 600 sheet.'

    # --- Polaroid Corporation integral -------------------------------------------------
    add(medium('polaroid_600', 'Polaroid 600 (Corp)', hd_table(c('polaroid_600_corp'), 640), False, 640, 'corp_integral',
               'H&D: ' + src('polaroid_600_corp') + ' Anchored at H(D=.75 green)=6.3/ISO lux s. Instax Mini spectral proxy.' + temp_note,
               meta('Polaroid', [1981, 2008], '600', 'integral', None, ['p600', 'polaroid_now']), print_=pr('sx70', {'white': WHITE}),
               spread=integral, aging=AGING['corp']))
    add(medium('polaroid_779', 'Polaroid 779 (High Definition)', hd_table(c('polaroid_779'), 640), False, 640, 'corp_integral',
               'H&D: ' + src('polaroid_779') + ' Anchored at H(D=.75 green)=6.3/ISO lux s. 2 min image emergence, ~4 min complete.' + temp_note,
               meta('Polaroid', [1990, 2008], '600', 'integral', None, ['p600', 'polaroid_now']), print_=pr('sx70', {'white': WHITE}),
               spread=integral, aging=AGING['corp'], extra={'tauS': tau_of(60, CORP_RATIO)}))
    add(medium('polaroid_spectra', 'Polaroid Spectra / Image', hd_table(c('polaroid_600_corp'), 640), False, 640, 'corp_integral',
               'H&D shared with the 600 sheet (990fds.pdf prints the identical plot): ' + src('polaroid_600_corp') + temp_note,
               meta('Polaroid', [1986, 2008], 'Spectra', 'integral', None, ['spectra']), print_=pr('spectra', {'white': WHITE}),
               spread=integral, aging=AGING['corp'], extra={'tauS': tau_of(40, CORP_RATIO), 'clockS': 110}))
    # --- Polaroid B.V. integral (reviewer-measured curve shape, 600 sheet toe) --------------
    bv_note = (' Shape from the 600 sheet, stretched to the 3.5-stop range measured on 2021 Color 600 by Analog.Cafe ('
               + curves['polaroid_bv_color_600_2021']['source'] + '). Casts fitted to reference prints (summary.json).')
    for sid, label, iso, cams, fmt, era in (
            ('polaroid_bv_color_600', 'Polaroid Color 600', 640, ['p600', 'polaroid_now'], '600', [2017, None]),
            ('polaroid_bv_color_itype', 'Polaroid Color i-Type', 640, ['polaroid_now'], 'i-Type', [2017, None]),
            ('polaroid_bv_color_sx70', 'Polaroid Color SX-70', 160, ['sx70'], 'SX-70', [2017, None])):
        add(medium(sid, label, hd_table(c('polaroid_600_corp'), iso, stretch=0.85), False, iso, 'bv_integral',
                   'BV colour: ' + bv_note + temp_note, meta('Polaroid B.V.', era, fmt, 'integral', None, cams),
                   print_=pr('bv', {'white': WHITE, 'black': BLACK}), spread=integral, aging=AGING['bv']))
    add(medium('polaroid_go_color', 'Polaroid Go Color', hd_table(c('polaroid_600_corp'), 640, stretch=0.85), False, 640, 'bv_integral',
               'As Color 600 in Go format (polaroid.com: same chemistry, 47×46 mm image).' + bv_note,
               meta('Polaroid B.V.', [2021, None], 'Go', 'integral', None, ['polaroid_go']),
               print_=pr('go', {'white': WHITE, 'black': BLACK}), spread=integral, aging=AGING['bv']))
    add(medium('polaroid_bv_bw', 'Polaroid B&W (600 / i-Type)', hd_table(c('polapan_400_572'), 640, stretch=0.9), True, 640, 'bv_integral',
               'H&D shape: ' + src('polapan_400_572') + ' stretched to the 3.5-stop B&W range measured by Analog.Cafe. 5–10 min.',
               meta('Polaroid B.V.', [2017, None], '600', 'integral', None, ['p600', 'polaroid_now']),
               print_=pr('bv', {'white': WHITE, 'black': BLACK}), spread=integral, aging=AGING['bv'],
               extra={'tauS': [150, 150, 150], 'tone': [0.94, 1.0, 1.12]}))
    # Duochrome: a silver-free two-dye image; tone sets the relative dye densities.
    for colour, tone in (('blue', [1.0, 0.5, 0.2]), ('red', [0.28, 1.0, 0.85]), ('green', [0.95, 0.35, 1.0]),
                         ('yellow', [0.25, 0.32, 1.0])):
        add(medium(f'polaroid_duochrome_{colour}', f'Polaroid Duochrome {colour.title()}', hd_table(c('polapan_400_572'), 640, stretch=0.8),
                   True, 640, 'bv_integral',
                   'Duotone integral film: one dye colour plus black/white (polaroid.com Duochrome; green = yellow + cyan dye). '
                   'H&D shape from ' + src('polapan_400_572') + '. Tone densities estimated from reference prints (blue reads cyan-blue: red absorbed most; refs/film/instant/polaroid_bv_duochrome).',
                   meta('Polaroid B.V.', [2017, None], '600', 'integral', None, ['p600', 'polaroid_now'], frame='black'),
                   print_=pr('bv', {'black': BLACK}), spread=integral, aging=AGING['bv'], extra={'tone': tone}))
    add(medium('polaroid_reclaimed_blue', 'Polaroid Reclaimed Blue', hd_table(c('polapan_400_572'), 640, stretch=0.75), True, 640, 'bv_integral',
               'Reclaimed Blue 2023: white to blue, 3 stops measured (' + curves['polaroid_bv_reclaimed_blue_600']['source'] + '); full at 24 h.',
               meta('Polaroid B.V.', [2023, 2023], '600', 'integral', None, ['p600', 'polaroid_now']),
               print_=pr('bv', {'white': WHITE}), spread=integral, aging=AGING['bv'],
               extra={'tone': [1.0, 0.62, 0.3]}))
    # --- Impossible Project ---------------------------------------------------------------
    imp = SPREAD['impossible']
    add(medium('impossible_px70_color_ff', 'Impossible PX 70 Color Shade First Flush', hd_table(c('polaroid_600_corp'), 125, stretch=0.7),
               False, 125, 'impossible_early',
               'Early Impossible colour (2010): strong blue cast, very low saturation, almost no red, still building after 10 min, '
               'needs shielding (chemistry.md §2, impossible-polaroid-bv.md). Shape from the 600 sheet; casts fitted to reference prints.',
               meta('Impossible Project', [2010, 2011], 'SX-70', 'integral', None, ['sx70']),
               print_=pr('sx70', {'white': WHITE}), spread=imp, aging=AGING['bv'],
               extra={'crosstalk': [[0.75, 0.15, 0.1], [0.12, 0.76, 0.12], [0.1, 0.15, 0.75]]}))
    add(medium('impossible_px680_color_protection', 'Impossible PX 680 Color Protection', hd_table(c('polaroid_600_corp'), 640, stretch=0.75),
               False, 640, 'impossible_late',
               'Impossible Color Protection 2012–14: warm, off colours, low contrast, 30–40 min (forum reports). Casts fitted to reference prints.',
               meta('Impossible Project', [2012, 2014], '600', 'integral', None, ['p600']),
               print_=pr('sx70', {'white': WHITE, 'black': BLACK, 'gold': GOLD, 'silver': SILVER}), spread=imp, aging=AGING['bv'],
               extra={'crosstalk': [[0.85, 0.1, 0.05], [0.08, 0.84, 0.08], [0.05, 0.1, 0.85]]}))
    add(medium('impossible_color_gen3', 'Impossible Color (Gen 3, 2016)', hd_table(c('polaroid_600_corp'), 640, stretch=0.8),
               False, 640, 'impossible_late',
               'Impossible Color 3.0: visible ~5 min, 90 % at ~20 min, set at ~1 h; warm: yellow, cool: green shadows (reviews).',
               meta('Impossible Project', [2016, 2017], '600', 'integral', None, ['p600', 'polaroid_now']),
               print_=pr('sx70', {'white': WHITE, 'black': BLACK}), spread=imp, aging=AGING['bv']))
    for sid, label, era, extra in (
            ('impossible_px100_silver_shade', 'Impossible PX 100 Silver Shade', [2010, 2012],
             {'tone': [0.7, 0.95, 1.5], 'tauS': [400, 400, 400]}),
            ('impossible_px600_silver_shade', 'Impossible PX 600 Silver Shade', [2010, 2013],
             {'tone': [0.82, 1.0, 1.35], 'tauS': [300, 300, 300]}),
            ('impossible_bw_gen2', 'Impossible B&W (Gen 2, 2015)', [2015, 2017], {'tone': [1.0, 1.0, 1.05], 'tauS': [30, 30, 30]})):
        add(medium(sid, label, hd_table(c('polapan_400_572'), 640 if '600' in sid or 'gen2' in sid else 150,
                                       stretch=0.65 if 'px' in sid else 0.85), True,
                   640 if '600' in sid or 'gen2' in sid else 150, 'impossible_early' if 'px' in sid else 'impossible_late',
                   'Impossible silver integral: sepia-brown, low Dmax, lifted blacks (2010 sheet ISO 150, ~3 min); '
                   'temperature sensitive. Shape from ' + src('polapan_400_572') + '; tone and range fitted to reference prints.',
                   meta('Impossible Project', era, 'SX-70' if '100' in sid else '600', 'integral', None,
                        ['sx70'] if '100' in sid else ['p600']),
                   print_=pr('sx70', {'white': WHITE}), spread=imp, aging=AGING['bv'], extra=extra))
    # --- Fujifilm -------------------------------------------------------------------------
    fuji = curves
    inst_meta = lambda fmt, cams, era: meta('Fujifilm', era, fmt, 'integral', None, cams)
    sq = CAT['instax_mini']
    add(medium('instax_square', 'Instax Square', sq['hd'], False, 800, 'instax',
               'Instax Mini sensitometry and spectral (AF3-076E) assumed for Square (no Square curve published). 62×62 mm.',
               inst_meta('Instax Square', ['instax_sq1'], [2017, None]), print_=pr('square', {'white': [0.88, 0.88, 0.87], 'black': BLACK}),
               spread={'streak': 0.015, 'unspread': [0.08, 0.08, 0.08]}, aging=AGING['instax'], spectral=sq['logSensitivity']))
    mono_hd = [[r[0], round((r[1] + r[2] + r[3]) / 3, 4)] for r in sq['hd']]
    for sid, label, tone, era, cams, fmt, key in (
            ('instax_mini_monochrome', 'Instax Mini Monochrome', [1.0, 1.0, 1.0], [2016, None], ['instax_mini12', 'lomo_instant'], 'Instax Mini', 'mini'),
            ('instax_square_monochrome', 'Instax Square Monochrome', [1.0, 1.0, 1.0], [2019, None], ['instax_sq1'], 'Instax Square', 'square')):
        add(medium(sid, label, mono_hd, True, 800, 'instax',
                   'Instax Monochrome: dye-based neutral black image. Mini curve averaged across channels (no Monochrome sheet).',
                   inst_meta(fmt, cams, era), print_=pr(key, {'white': [0.88, 0.88, 0.87]}),
                   spread={'streak': 0.015, 'unspread': [0.08, 0.08, 0.08]}, aging=AGING['instax'],
                   spectral=SPECTRAL_MONO, extra={'tone': tone}))
    fp_spec = None
    ss = fuji['fp100c'].get('spectral_sensitivity')
    if isinstance(ss, dict) and isinstance(ss.get('channels'), dict) and all(k in ss['channels'] for k in 'rgb'):
        fp_spec = [[[round(a, 1), round(b, 3)] for a, b in sorted(ss['channels'][k])] for k in 'rgb']
    add(medium('fp100c', 'Fujifilm FP-100C', hd_table(c('fp100c'), 100, absolute=True), False, 100, 'peel',
               'H&D and spectral: ' + src('fp100c') + ' 90 s at 25 °C; early peel magenta-red, late peel green.',
               meta('Fujifilm', [2002, 2016], 'Pack 3.25×4.25', 'peel-apart positive', None, ['land_250']),
               print_=pr('pack', {'white': [0.89, 0.89, 0.88]}), spread=SPREAD['peel'], aging=AGING['peel'],
               spectral=fp_spec, extra={'tauS': tau_of(25, [1.3, 1.1, 1.0]), 'pullS': 90, 'dyeEa': 43000, 'timingEa': 43000, 'transferUm': 42}))
    for sid, label, key, iso, era in (('fp3000b', 'Fujifilm FP-3000B', 'fp3000b', 3200, [1996, 2016]),
                                      ('fp100b', 'Fujifilm FP-100B', 'fp100b', 100, [2002, 2010])):
        add(medium(sid, label, hd_table(c(key), iso, absolute=True), True, iso, 'peel_bw',
                   'H&D: ' + src(key), meta('Fujifilm', era, 'Pack 3.25×4.25', 'peel-apart positive', None, ['land_250']),
                   print_=pr('pack', {'white': [0.89, 0.89, 0.88]}), spread=SPREAD['peel'], aging=AGING['peel'],
                   extra={'tone': [1.0, 1.0, 1.02], **BW_PULL[sid]}))
    # --- Polaroid peel-apart --------------------------------------------------------------
    # τ (yellow) per CHEMISTRY.md §4.9; pull times: 669 60 s, 679/690 90 s [estimates].
    for sid, label, key, iso, era, fmt, pkey, cams, tau, pull in (
            ('polacolor_669', 'Polacolor 669', 'polacolor_er_669', 80, [1980, 2008], 'Pack 3.25×4.25', 'pack', ['land_250'], 17, 60),
            ('polacolor_679', 'Polacolor Pro 100 (679)', 'polacolor_pro100_679', 100, [1995, 2008], 'Pack 3.25×4.25', 'pack', ['land_250'], 25, 90),
            ('polacolor_690', 'Polacolor 690', 'polacolor_690', 100, [1993, 2008], 'Pack 3.25×4.25', 'pack', ['land_250'], 25, 90),
            ('polacolor_809', 'Polacolor 8×10 (809)', 'polacolor_er_669', 80, [1980, 2008], '8×10', 'eight10', ['lf_8x10'], 17, 60)):
        add(medium(sid, label, hd_table(c(key), iso), False, iso, 'peel',
                   'H&D: ' + src(key) + ' Anchored at H(D=.75 green)=6.3/ISO lux s. Instax spectral proxy.',
                   meta('Polaroid', era, fmt, 'peel-apart positive', None, cams),
                   print_=pr(pkey, {'white': [0.88, 0.88, 0.86]}), spread=SPREAD['peel'], aging=AGING['peel'],
                   extra={'tauS': tau_of(tau, [1.3, 1.1, 1.0]), 'pullS': pull}))
    for sid, label, key, iso, era, fmt, pkey, cams, tau in (
            ('polaroid_665', 'Polaroid 665 P/N (print)', 'polaroid_665_pn', 80, [1961, 2008], 'Pack 3.25×4.25', 'pack', ['land_250'], 7),
            ('polaroid_55', 'Polaroid Type 55 P/N (print)', 'polaroid_55_pn', 50, [1961, 2008], '4×5', 'four5', ['lf_545'], 6)):
        add(medium(sid, label, hd_table({'mono': c(key)['mono']}, iso), True, iso, 'peel_bw',
                   'Print H&D: ' + src(key) + ' Anchored at H(D=.75)=6.3/ISO lux s.',
                   meta('Polaroid', era, fmt, 'peel-apart positive', None, cams),
                   print_=pr(pkey, {'white': [0.9, 0.9, 0.88]}), spread=SPREAD['peel'], aging=AGING['peel'],
                   extra={'tauS': [tau, tau, tau], 'tone': [0.98, 1.0, 1.04], **BW_PULL[sid]}))
    # --- Reclaimed negatives (transmission, scanned) ---------------------------------------
    trix = next(m for m in json.loads((ROOT / 'data/parts/media.json').read_text()) if m['id'] == 'trix')
    for sid, label, key, iso, cams, era in (
            ('polaroid_665_negative', 'Polaroid 665 P/N (negative)', 'polaroid_665_pn', 80, ['land_195'], [1961, 2008]),
            ('polaroid_55_negative', 'Polaroid Type 55 P/N (negative)', 'polaroid_55_pn', 25, ['lf_545_neg'], [1961, 2008])):
        ch = c(key)
        grid, pos = resample(ch['mono'])
        print_iso = 50 if '55' in sid else iso  # Type 55 negatives want about EI 25 (one stop more than the print)
        offset = math.log10(6.3 / print_iso) - x_at(grid, pos, 0.75)  # same exposure axis as the print
        g2, neg = resample(ch['negative_transmission'])
        hd = [[round(float(x + offset), 4), round(float(d), 4)] for x, d in zip(g2, neg)]
        hd = [[round(hd[0][0] - 1.5, 4), hd[0][1]]] + hd + [[round(hd[-1][0] + 1.5, 4), hd[-1][1]]]
        entry = medium(sid, label, hd, True, iso, 'peel_bw',
                       'Negative transmission H&D on the print exposure axis: ' + src(key) +
                       ' Cleared in sodium sulfite (chemistry.md 1.5). 160-180 lp/mm. Pod spread texture shared with the print.',
                       meta('Polaroid', era, 'Pack 3.25×4.25' if '665' in sid else '4×5', 'peel-apart negative', None, cams),
                       impl='photochemical_bw', spread=SPREAD['peel'], aging=AGING['peel'])
        entry['params'].update(rms=[11, 11, 11], mtf50=[70, 70, 70], halo=[0, 0, 0])
        entry['base'] = trix['base']
        # The scanned sheet: clear base past the reagent margin, a fog line at
        # the reagent front and a few lift-off flecks from peeling (estimates).
        entry['print'] = {'sizeMm': [127, 102] if '55' in sid else [108, 83], 'offsetMm': [0, 0], 'frames': {'scan': [0, 0, 0]},
                          'raggedMm': 1.2, 'edgeFog': 0.35, 'liftoff': 2, 'notches': NOTCHES.get(sid, [])}
        if sid in CODES:
            entry['print']['codes'] = CODES[sid]
        add(entry)
    # FP-100C reclaimed: the dye releasers that did not transfer stay in the negative,
    # so its dye density is the complement of the print's (estimated 0.55 efficiency),
    # on a stained base left after the black backing is bleached off.
    fp = hd_table(c('fp100c'), 100, absolute=True)
    dmax = [max(r[j] for r in fp) for j in (1, 2, 3)]
    stain = [0.22, 0.30, 0.42]
    neg = [[r[0]] + [round(stain[j] + 0.55 * (dmax[j] - r[j + 1]), 4) for j in range(3)] for r in fp]
    entry = medium('fp100c_negative', 'Fujifilm FP-100C (reclaimed negative)', neg, False, 100, 'peel',
                   'Estimated: complement of the FP-100C print curve (' + src('fp100c') + ') at 0.55 dye efficiency on a '
                   'bleached, blue-stained base (chemistry.md 1.5: bleach removes the black backing). No published negative curve. '
                   'Scanned unmasked.', meta('Fujifilm', [2002, 2016], 'Pack 3.25×4.25', 'peel-apart negative', None, ['land_195']),
                   impl='photochemical_negative', spectral=fp_spec, spread=SPREAD['peel'], aging=AGING['peel'])
    entry['params'].update(rms=[14, 14, 14], mtf50=[30, 30, 30], halo=[0, 0, 0])
    entry['base'] = trix['base']
    add(entry)
    add(medium('polaroid_sx70_1972', 'Polaroid SX-70 Land Film (1972)', hd_table(c('polaroid_600_corp'), 150, stretch=0.8), False, 150,
               'sx70_1972', 'Original SX-70 film: soft, cool-to-neutral, fully developed within 10 minutes (Popular Mechanics 1973 via '
               'Wikipedia SX-70). No curve published: 600 sheet shape at lower contrast; casts fitted to reference prints.' ,
               meta('Polaroid', [1972, 1980], 'SX-70', 'integral', None, ['sx70']), print_=pr('sx70', {'white': WHITE}),
               spread=integral, aging=AGING['corp']))
    add(medium('polaroid_672', 'Polapan 400 (672)', hd_table(c('polapan_400_572'), 400), True, 400, 'peel_bw',
               'H&D: ' + src('polapan_400_572') + ' (672 pack and 572 sheet share the sheet). 45 s at 21 °C, 30 s at 24–35 °C.',
               meta('Polaroid', [1990, 2008], 'Pack 3.25×4.25', 'peel-apart positive', None, ['land_250']),
               print_=pr('pack', {'white': [0.9, 0.9, 0.88]}), spread=SPREAD['peel'], aging=AGING['peel'],
               extra={'tauS': [11, 11, 11], 'tone': [0.98, 1.0, 1.03], **BW_PULL['polaroid_672']}))
    # --- Large format: 4×5 sheet and pack, 3¼×4¼ pack, 8×10, 20×24, 40×80 -------------------
    # Development times are the data sheets' 21 °C values; tau = time / 3
    # (95 % transfer). Curves shared within an emulsion family per large-format.md.
    lf_note = ' Format, ISO and development time: refs/film/instant-research/large-format.md.'
    for sid, label, key, iso, era, fmt, pkey, cams, dev, mono, extra in (
            ('polaroid_52', 'Polapan Pro 400 (52 / 552)', 'polapan_52', 400, [1959, 2008], '4×5', 'four5', ['lf_545', 'lf_550'], 20, True, {}),
            ('polaroid_53', 'Polaroid 53 / 553 (ISO 800)', 'polaroid_53', 800, [1983, 2008], '4×5', 'four5', ['lf_545', 'lf_550'], 45, True, {}),
            ('polaroid_54', 'Polapan Pro 100 (54 / 554)', 'polapan_pro100_54', 100, [1994, 2008], '4×5', 'four5', ['lf_545', 'lf_550'], 45, True, {}),
            ('polaroid_57', 'Polaroid 57 (ISO 3000)', 'polaroid_57_667', 3000, [1971, 2008], '4×5', 'four5', ['lf_545'], 20, True, {}),
            ('polaroid_72', 'Polapan 400 (72 / 572)', 'polapan_400_72', 400, [1990, 2008], '4×5', 'four5', ['lf_545', 'lf_550'], 45, True, {}),
            ('polacolor_58', 'Polacolor 58 (4×5, ER curve stand-in)', 'polacolor_er_669', 75, [1963, 1976], '4×5', 'four5', ['lf_545'], 60, False,
             {'source': ' No 58 data sheet survives: Polacolor ER curve used as an estimate.'}),
            ('polacolor_59', 'Polacolor ER (59 / 559)', 'polacolor_er_669', 80, [1980, 2008], '4×5', 'four5', ['lf_545', 'lf_550'], 60, False, {}),
            ('polacolor_79', 'Polacolor Pro 100 (79 / 579)', 'polacolor_pro100_t79', 100, [1995, 2008], '4×5', 'four5', ['lf_545', 'lf_550'], 90, False, {}),
            ('polaroid_664', 'Polapan Pro 100 pack (664)', 'polapan_pro100_54', 100, [1994, 2008], 'Pack 3.25×4.25', 'pack', ['land_250'], 45, True, {}),
            ('polaroid_667', 'Polaroid 667 (ISO 3000 pack)', 'polaroid_667_pack', 3000, [1971, 2008], 'Pack 3.25×4.25', 'pack', ['land_250'], 45, True, {}),
            ('polaroid_803', 'Polaroid 803 (8×10 B&W, ISO 800)', 'polaroid_53', 800, [1983, 2008], '8×10', 'eight10', ['lf_8x10'], 45, True, {}),
            ('polaroid_804', 'Polapan Pro 100 8×10 (804)', 'polapan_pro100_54', 100, [1994, 2008], '8×10', 'eight10', ['lf_8x10'], 45, True, {}),
            ('polacolor_20x24', 'Polacolor ER 20×24', 'polacolor_er_669', 80, [1978, 2008], '20×24', 'p20x24', ['p20x24'], 80, False, {}),
            ('polacolor7_20x24', 'Polacolor 7 20×24 (690 chemistry, ISO est.)', 'polacolor_690', 100, [1995, 2008], '20×24', 'p20x24', ['p20x24'], 90, False, {}),
            ('polapan_20x24', 'Polapan 400 20×24 (ISO est.)', 'polapan_400_572', 400, [1978, 2008], '20×24', 'p20x24', ['p20x24'], 45, True, {}),
            ('polacolor_40x80', 'Polacolor ER 40×80 (museum camera)', 'polacolor_er_669', 80, [1976, 1990], '40×80', 'p40x80', ['p40x80'], 90, False, {})):
        tau = dev / 3
        ch = c(key)
        if mono:
            hd = hd_table({'mono': ch['mono']}, iso)
            add(medium(sid, label, hd, True, iso, 'peel_bw', 'H&D: ' + src(key) + ' Anchored at H(D=.75)=6.3/ISO lux s.' + lf_note + extra.get('source', ''),
                       meta('Polaroid', era, fmt, 'peel-apart positive', None, cams),
                       print_=pr(pkey, {'white': [0.9, 0.9, 0.88]}), spread=SPREAD['peel'], aging=AGING['peel'],
                       extra={'tauS': [tau] * 3, 'pullS': dev, 'tone': [0.99, 1.0, 1.02]}))
        else:
            add(medium(sid, label, hd_table(ch, iso), False, iso, 'peel',
                       'H&D: ' + src(key) + ' Anchored at H(D=.75 green)=6.3/ISO lux s. Instax spectral proxy.' + lf_note + extra.get('source', ''),
                       meta('Polaroid', era, fmt, 'peel-apart positive', None, cams),
                       print_=pr(pkey, {'white': [0.88, 0.88, 0.86]}), spread=SPREAD['peel'], aging=AGING['peel'],
                       extra={'tauS': tau_of(tau, [1.3, 1.1, 1.0]), 'pullS': dev}))
    stocks['polacolor_809']['cameras'] = ['lf_8x10']
    # Impossible and B.V. 8×10 are integral sheets run through the 81-12 processor:
    # the same emulsions as their 600-format siblings, ISO 640, B.V. 8×10 "silver" frame.
    for sid, base, label, era, maker in (
            ('impossible_8x10_color', 'impossible_color_gen3', 'Impossible Color 8×10', [2014, 2017], 'Impossible Project'),
            ('impossible_8x10_bw', 'impossible_bw_gen2', 'Impossible B&W 8×10', [2013, 2017], 'Impossible Project'),
            ('bv_8x10_color', 'polaroid_bv_color_600', 'Polaroid Color 8×10', [2017, None], 'Polaroid B.V.'),
            ('bv_8x10_bw', 'polaroid_bv_bw', 'Polaroid B&W 8×10', [2017, None], 'Polaroid B.V.')):
        e = json.loads(json.dumps(stocks[base]))
        e.update(id=sid, label=label, era=era, maker=maker, format='8×10', type='integral', cameras=['lf_8x10'])
        e['print'] = pr('eight10int', {'silver': [0.6, 0.61, 0.62], 'white': WHITE})
        # The 8×10 trap has no acid neutraliser: paste bunches and browns at the trap end.
        e['instant']['spread'] = {**e['instant'].get('spread', {}), 'blob': 0.6}
        e['source'] = 'Emulsion as ' + base + ' (its curve, chemistry and fit); 8×10 integral sheet run through the 81-12 processor.' + lf_note + ' ' + e['source']
        fit = FIT.get(sid, {})  # the 8×10 prints' own fit, on top of the base emulsion's
        e['instant'].update(fit.get('instant', {}))
        if fit.get('balance') and len(e['hd'][0]) == 4:
            hd = e['hd']
            e['hd'] = [[r[0]] + [round(float(np.interp(r[0] - fit['balance'][j], [q[0] for q in hd], [q[j + 1] for q in hd])), 4)
                                 for j in range(3)] for r in hd]
        if fit.get('source'):
            e['source'] += ' 8×10: ' + fit['source']
        add(e)

    if '--write' in sys.argv:
        data = json.loads(INSTANT.read_text())
        data['stocks'] = stocks
        # Pre-existing instant parts take the family kinetics (CHEMISTRY.md §4.9).
        legacy = ('delayS', 'tauS', 'clearDelayS', 'clearS', 'capS', 'activation', 'drift', 'driftS', 'opacifier',
                  'opacifierOD', 'layerActivation', 'clearActivation', 'tempYield', 'tempShift')
        for sid, chem, mono in (('instant', 'bv_integral', False), ('time_zero', 'corp_integral', False),
                                ('sx70_bw', 'bv_integral', True), ('instax_mini', 'instax', False),
                                ('instax_wide', 'instax', False)):
            base = data['existing'][sid]['instant']
            fam = medium(sid, '', [[0, 0, 0, 0]], mono, 100, chem, '', {})['instant']
            for key in legacy:
                base.pop(key, None)
            for key in ('transferUm', 'tauS', 'delayS', 'clockS', 'dyeEa', 'timingEa', 'storageEa', 'clearing', 'opacifierOD', 'opacifierMinOD',
                        'opacifierS', 'tempYield', 'tempShift'):
                if key in fam:
                    base[key] = fam[key]
        for sid, fit in FIT.items():  # overlay fits for the pre-existing instant parts
            if sid in data['existing']:
                base = data['existing'][sid]
                base['instant'].update(fit['instant'])
                base['source'] = base['source'].split(' Tone, residual')[0] + ' ' + fit['source']
        INSTANT.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    print(len(stocks), 'stocks;', 'temperature', TEMP)


if __name__ == '__main__':
    main()
