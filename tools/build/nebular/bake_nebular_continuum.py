# Bake the line-free nebular continuum (free-free, free-bound, two-photon)
# of the Byler et al. (2017) CLOUDY grid (FSPS ZAU_ND_mist.cont, L_nu / Q in
# Lsun/Hz per ionising photon/s) onto the renderer's 256-bin rest grid
# (default_sed_v2.json scrubber.wavelength_um), averaged over each bin in
# ln(lambda), at log U = -2.5 (the continuum depends on U only through T_e).
# usage: python3 -I bake_nebular_continuum.py <byler dir> <default_sed_v2.json> <out.json>
import json, math, sys
src, sed, dst = sys.argv[1:4]
grid = json.load(open(sed))['scrubber']['wavelength_um']
rows = open(f'{src}/nebular/ZAU_ND_mist.cont').read().split('\n')
lam = [float(x) * 1e-4 for x in rows[1].split()]
recs = {}
for r in range(770):
    par = tuple(float(x) for x in rows[2 + 2 * r].split())
    if abs(par[2] + 2.5) > 1e-6:
        continue
    recs[par[:2]] = [float(x) for x in rows[3 + 2 * r].split()]
zs = sorted(set(k[0] for k in recs)); ages = sorted(set(k[1] for k in recs))
edges = [math.sqrt(grid[i] * grid[i + 1]) for i in range(len(grid) - 1)]
edges = [grid[0] ** 2 / edges[0]] + edges + [grid[-1] ** 2 / edges[-1]]
def binned(v):
    out = []
    for b in range(len(grid)):
        lo, hi = edges[b], edges[b + 1]
        acc = w = 0.0
        for i in range(1, len(lam)):
            a, c = max(lam[i - 1], lo), min(lam[i], hi)
            if c <= a: continue
            d = math.log(c / a)
            acc += d * 0.5 * (v[i - 1] + v[i]); w += d
        out.append(round(math.log10(max(acc / w, 1e-95)), 4) if w > 0 else -95)
    return out
table = [[binned(recs[(z, a)]) for a in ages] for z in zs]
json.dump({'provenance': 'Byler et al. 2017 (FSPS ZAU_ND_mist.cont, commit 53541859, MIT), log U = -2.5, '
           'bin-averaged onto default_sed_v2 scrubber grid by tools/build/nebular/bake_nebular_continuum.py. '
           'log10(L_nu / Q) in Lsun/Hz per photon/s.',
           'log10ZSolar': zs, 'ageYr': ages, 'log10LnuPerQ': table}, open(dst, 'w'))
print(len(zs), len(ages), len(grid))
