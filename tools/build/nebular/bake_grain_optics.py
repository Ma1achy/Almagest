# Bake the grain-model optics the renderer reads (k(lambda)/k_V, albedo, g,
# <cos^2>) from Draine (2003) / WD01 Milky Way tables at R_V 3.1, 4.0, 5.5.
# usage: python3 -I bake_grain_optics.py <extcurvs dir> <out.json>
# The tables themselves are never committed; only this resampled bake.
import json, math, sys
src, dst = sys.argv[1], sys.argv[2]
FILES = {3.1: 'kext_albedo_WD_MW_3.1_60_D03.all', 4.0: 'kext_albedo_WD_MW_4.0A_40_D03.all', 5.5: 'kext_albedo_WD_MW_5.5A_30_D03.all'}
def read(path):
    rows, body, gd = [], False, None
    for line in open(path, encoding='latin-1'):
        if 'M_gas/M_dust' in line:
            gd = float(line.split()[0])
        if line.startswith('-----'):
            body = True; continue
        if not body: continue
        f = line.split()
        if len(f) < 6: continue
        rows.append(tuple(float(x) for x in f[:6]))
    rows.sort()
    return rows, gd
# Log grid 0.0912-1000 um, 32 points per decade (the optical/UV structure,
# 2175 A bump and 9.7/18 um silicate features are resolved).
N = int(round(32 * math.log10(1000 / 0.0912))) + 1
grid = [0.0912 * (1000 / 0.0912) ** (i / (N - 1)) for i in range(N)]
out = {'provenance': 'Draine 2003 ApJ 598, 1017 / Weingartner & Draine 2001 MW tables kext_albedo_WD_MW_{3.1_60,4.0A_40,5.5A_30}_D03.all '
       '(Princeton dust pages), log-resampled by tools/build/nebular/bake_grain_optics.py. kRel = C_ext(lambda)/C_ext(0.55 um).',
       'lambdaUm': [round(x, 6) for x in grid], 'rV': [], 'kRel': [], 'albedo': [], 'g': [], 'cos2': [], 'cExtVPerH': [], 'gasToDust': []}
for rv, name in FILES.items():
    rows, gd = read(f'{src}/{name}')
    lam = [r[0] for r in rows]
    def interp(col, x):
        # linear in log lambda
        j = 1
        while j < len(lam) - 1 and lam[j] < x: j += 1
        t = (math.log(x) - math.log(lam[j - 1])) / (math.log(lam[j]) - math.log(lam[j - 1]))
        t = min(max(t, 0), 1)
        return (1 - t) * rows[j - 1][col] + t * rows[j][col]
    cv = interp(3, 0.55)
    out['rV'].append(rv)
    out['kRel'].append([round(interp(3, x) / cv, 6) for x in grid])
    out['albedo'].append([round(interp(1, x), 5) for x in grid])
    out['g'].append([round(interp(2, x), 5) for x in grid])
    out['cos2'].append([round(interp(5, x), 5) for x in grid])
    out['cExtVPerH'].append(cv)
    out['gasToDust'].append(gd)
    print(rv, 'C_ext(V)/H', cv, 'A_V/N_H', 1.086 * cv, 'G/D', gd, 'k(0.44)', interp(3, 0.44) / cv)
json.dump(out, open(dst, 'w'))
