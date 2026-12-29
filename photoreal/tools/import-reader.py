"""Run with filmstocks root. Also needs sibling filmcal/data/cie."""
import csv
import json
import sys
from pathlib import Path
import numpy as np

root = Path(sys.argv[1])
nm = np.arange(400, 701, 10)


def read(name):
    path = root/'curves'/('film_'+name+'_dye_density.csv')
    rows = list(csv.DictReader(line for line in path.read_text().splitlines() if not line.startswith('#')))
    return {k: np.interp(nm, *zip(*[(float(r['wavelength_nm']), float(r[k])) for r in rows if r[k]]))
            for k in rows[0] if k.startswith('D_')}


def dyes(table):
    return np.stack([table['D_'+k] for k in ('cyan', 'magenta', 'yellow')], axis=1)


# Kodak H-1-2383 (8-26) p5 log S at D=1, manual knots ~0.1 log.
# https://www.kodak.com/content/products-brochures/motion-picture/KODAK-VISION-Color-Print-Film-2383-3383-technical-information.pdf
def response(x, y):
    return 10**np.interp(nm, x, y, left=-10, right=-10)


printer = np.stack([
    response([585,610,630,660,680,695,710,730], [-2.5,-2.2,-1.85,-1.7,-1.25,-1.08,-1.5,-3]),
    response([450,475,500,525,540,550,565,585,590], [-1.75,-1.4,-1,-.9,-.65,-.2,-1,-2.2,-3]),
    response([400,420,440,460,470,480,490,505,510], [-.35,-.1,.1,.45,.65,.4,-.3,-2,-3])
], axis=1) * (nm**-5.0/np.expm1(14387769/(3200*nm)))[:, None]
cie = root.parent/'filmcal/data/cie'
xyz = np.genfromtxt(cie/'CIE_xyz_1931_2deg.csv', delimiter=',')
day = np.genfromtxt(cie/'CIE_illum_D55.csv', delimiter=',')
# D55 viewer with diagonal white adaptation in linear RGB.
viewer = np.nan_to_num(xyz[nm-360,1:]) @ np.array([
    [3.24045,-1.53714,-.49853],[-.96927,1.87601,.04156],[.05564,-.20403,1.05723]]).T
viewer *= np.interp(nm, *day.T)[:, None]
out = {}
for key in ['portra_400', 'ektar_100', 'unmasked'] + sorted(
        p.name[5:-16] for p in (root/'curves').glob('film_*_dye_density.csv')
        if not p.name.startswith(('film_instax','film_portra_400','film_ektar_100'))):
    bare = key == 'unmasked'
    t = read('vision3_500t_remjet' if bare else key)
    slide = 'D_min' not in t
    a = dyes(t if 'D_cyan' in t else read('vision3_500t_remjet'))
    base = np.zeros(len(nm)) if slide or bare else t['D_min']
    if not slide and not bare:
        # Estimate coloured coupler budget above support fog. Allocate
        # cancellation to C,M side bands in proportion to unwanted D,
        # bounded by available mask and the measured neutral increment.
        side = a.copy()
        side[nm >= 600,0] = 0
        side[(nm >= 500) & (nm < 600),1] = 0
        side[:,2] = 0
        budget = (base-base.min())/.75
        a -= side*np.minimum(.95, budget/(side.sum(1)+1e-9))[:,None]
        a *= (np.maximum(0,t['D_mid_neutral']-base)/a.sum(1))[:,None]
    # Status-to-analytical conversion estimate using peak bands.
    a /= a[[25,14,5],range(3)]
    w = viewer if slide else printer
    w = w/w.sum(0)
    out[key] = np.column_stack([a,base,w]).round(7).tolist()
Path('data/parts/reader.json').write_text(json.dumps(out,allow_nan=False,separators=(',',':'))+'\n')
