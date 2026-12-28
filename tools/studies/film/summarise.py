"""Compact per-stock measurement file (committed) from bench and reference stats.

python3 -I tools/studies/film/summarise.py <benchStats.json> <refStatsDir> <haloDir> <out.json>

benchStats.json is stats.py bench output; refStatsDir holds stats.py images
outputs named <stock>.json; haloDir holds halo.py outputs named
halo-ref-<group>.json and the matching render measurements.
"""
import glob
import json
import os
import sys


def grain_slope(psd):
    """Log-log slope of the scan luminance power spectrum, 10-40 c/mm."""
    import math
    pts = [(math.log(f), math.log(p)) for f, p in psd if 10 <= f <= 40 and p > 0]
    if len(pts) < 3:
        return None
    n = len(pts)
    mx = sum(x for x, _ in pts)/n
    my = sum(y for _, y in pts)/n
    return round(sum((x-mx)*(y-my) for x, y in pts)/sum((x-mx)**2 for x, _ in pts), 3)


def main():
    bench, refdir, halodir, out = sys.argv[1:5]
    b = json.load(open(bench))
    result = {'_about': 'Render statistics from tools/film/bench.mjs + stats.py (BabelColor ColorChecker under 5500 K '
                        'Planck, 18% grey at box speed; negatives scanned with the per-stock film term) and medians of '
                        'reference photographs (stats.py images; scene-dependent, a sanity check only). Tungsten-balanced stocks (800T, Vision3 T) read ~16 C* blue on this daylight chart, ~3 under tungsten. Hues in degrees '
                        'CIELAB, chroma C*. Grain: 48 um aperture RMS x1000 at net D 1.0 against the datasheet value; '
                        'PSD slope of scan luminance at 4000 ppi.'}
    for sid, s in sorted(b.items()):
        c = s['charts'].get('day+0', {}).get('raw') if s.get('charts') else None
        row = {'label': s['label']}
        if c:
            row['render'] = {'neutralChroma': c['neutralChroma'], 'chroma': c['chromaMean'],
                             'skinHue': round(c['skin'][1][0], 1), 'skinChroma': round(c['skin'][1][1], 1),
                             'foliageHue': round(c['foliage'][0][0], 1), 'skyHue': round(c['sky'][0][0], 1),
                             'midGamma': s['ramp']['midGamma'], 'toeStop': s['ramp']['toeStop'],
                             'shoulderStop': s['ramp']['shoulderStop']}
        if s.get('grain'):
            g = s['grain']
            row['grain'] = {'rms48': g['rms48'], 'datasheet': [round(x, 2) for x in g['datasheet']],
                            'psdSlope': grain_slope(g['psd'])}
        ref = os.path.join(refdir, sid+'.json')
        if os.path.exists(ref):
            row['reference'] = json.load(open(ref))['summary']
        result[sid] = row
    halo = {}
    for p in sorted(glob.glob(os.path.join(halodir, 'halo-*.json'))):
        name = os.path.basename(p)[5:-5]
        halo[name] = {k: v for k, v in json.load(open(p))['summary'].items()}
    result['_halation'] = halo
    json.dump(result, open(out, 'w'), indent=1)


if __name__ == '__main__':
    main()
