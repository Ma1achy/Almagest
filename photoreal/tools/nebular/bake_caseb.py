# Bake H I Case-B recombination line emissivities from Storey & Hummer 1995
# (VizieR VI/64, e1b.d) into a small JSON for the renderer.
# usage: python3 -I bake_caseb.py <e1b.d> <out.json>
import json, math, sys

src, dst = sys.argv[1], sys.argv[2]
tok = open(src).read().split('\n')
ntemp, ndens = map(int, tok[0].split())
NCUT = 25
NE = NCUT * (NCUT - 1) // 2
lines = tok[1:]
pos = 0
blocks = []
for it in range(ntemp):
    for idn in range(ndens):
        h = lines[pos]; pos += 1
        dens = float(h[1:11]); temp = float(h[16:26]); ncut = int(h[39:41])
        assert ncut == NCUT, h
        vals = []
        while len(vals) < NE:
            row = lines[pos]; pos += 1
            for k in range(0, len(row.rstrip()), 10):
                vals.append(float(row[k:k + 10]))
        blocks.append((temp, dens, vals))

def idx(nu, nl):
    return ((NCUT - nu) * (NCUT + nu - 1)) // 2 + nl - 1

# Air wavelengths (um) above 2000 A, Rydberg formula with reduced mass, then
# Edlen air correction (Morton 2000). Cloudy and Byler+17 label lines in air.
RH = 109677.58340  # cm^-1, hydrogen
def vac_um(nu, nl):
    return 1e4 / (RH * (1 / nl ** 2 - 1 / nu ** 2))
def air_um(nu, nl):
    v = vac_um(nu, nl) * 1e4  # A
    s2 = (1e4 / v) ** 2
    n = 1 + 8.34254e-5 + 2.406147e-2 / (130 - s2) + 1.5998e-4 / (38.9 - s2)
    return v / n / 1e4

LINES = {
    'Ha': (3, 2), 'Hb': (4, 2), 'Hg': (5, 2), 'Hd': (6, 2), 'He': (7, 2),
    'Paa': (4, 3), 'Pab': (5, 3), 'Pag': (6, 3), 'Bra': (5, 4), 'Brg': (7, 4),
}
# Then the total recombination coefficients a(ndens, ntemp), free format,
# Fortran column order (density fastest).
rest = ' '.join(lines[pos:]).split()
alpha = [float(x) for x in rest[:ntemp * ndens]]
temps = sorted(set(b[0] for b in blocks))
dens = sorted(set(b[1] for b in blocks))
table = {name: [[None] * len(dens) for _ in temps] for name in LINES}
for temp, d, vals in blocks:
    i, j = temps.index(temp), dens.index(d)
    for name, (nu, nl) in LINES.items():
        table[name][i][j] = vals[idx(nu, nl)]
# Report the parser check.
i4, j2 = temps.index(1e4), dens.index(1e2)
hb = table['Hb'][i4][j2]
alphaB = [[alpha[it * ndens + jd] for jd in range(ndens)] for it in range(ntemp)]
print('alpha_B(1e4,1e2) =', alphaB[temps.index(1e4)][dens.index(1e2)])
print('Hb(1e4,1e2) =', hb, ' Ha/Hb =', table['Ha'][i4][j2] / hb, ' Hg/Hb =', table['Hg'][i4][j2] / hb)
json.dump({
    'provenance': 'Storey & Hummer 1995, MNRAS 272, 41 (VizieR VI/64, e1b.d), H I Case B; '
                  'baked by bake_caseb.py. Emissivity 4 pi j / (n_e n_p) in erg cm^3 s^-1.',
    'log10TeK': [round(math.log10(t), 5) for t in temps],
    'log10NeCm3': [round(math.log10(x), 5) for x in dens],
    'log10AlphaB': [[round(math.log10(v), 5) for v in row] for row in alphaB],
    'lines': {name: {'nu': nu, 'nl': nl, 'airUm': round(air_um(nu, nl) if vac_um(nu, nl) > 0.2 else vac_um(nu, nl), 7),
                     'log10Emissivity': [[round(math.log10(v), 5) for v in row] for row in table[name]]}
              for name, (nu, nl) in LINES.items()},
}, open(dst, 'w'))
