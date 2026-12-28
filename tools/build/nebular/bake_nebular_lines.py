# Bake the H II region line table the renderer reads from the Byler et al.
# (2017) CLOUDY grid shipped with FSPS (ZAU_ND_mist.lines: MIST ionising
# spectra, no dust inside the H II region): L_line / Q in Lsun per ionising
# photon per second, on 11 log Z x 10 ages x 7 log U.
# usage: python3 -I bake_nebular_lines.py <byler dir> <out.json>
# The grid itself is never committed; only the selected lines.
import json, math, sys
src, dst = sys.argv[1], sys.argv[2]
info = [l.strip().split(',', 1) for l in open(f'{src}/data/emlines_info.dat') if l.strip()]
names = [n for _, n in info]
WANT = {
    'OII3726': '[O II] 3726', 'OII3729': '[O II] 3729', 'NeIII3869': '[Ne III] 3869',
    'Hd': 'Ba-delta 4101.76A', 'Hg': 'Ba-gamma 4341', 'Hb': 'Ba-beta 4861',
    'OIII4959': '[O III] 4959', 'OIII5007': '[O III] 5007', 'HeI5876': 'He I 5875.64A',
    'OI6300': '[O I] 6300', 'NII6548': '[N II] 6548', 'Ha': 'Ba-alpha 6563', 'NII6584': '[N II] 6584',
    'SII6716': '[S II] 6716', 'SII6731': '[S II] 6731', 'SIII9069': '[S III] 9069', 'SIII9532': '[S III] 9532',
    'Pab': 'Pa-beta 1.28181um', 'Paa': 'Pa-alpha 1.8751um', 'Brg': 'Br-gamma 2.16553um',
}
idx = {k: names.index(v) for k, v in WANT.items()}
rows = open(f'{src}/nebular/ZAU_ND_mist.lines').read().split('\n')
head = rows[0].split()
lam = [float(x) for x in rows[1].split()]
recs = []
for r in range(770):
    par = [float(x) for x in rows[2 + 2 * r].split()]
    val = [float(x) for x in rows[3 + 2 * r].split()]
    recs.append((par, val))
logZ = sorted(set(p[0] for p, _ in recs))
age = sorted(set(p[1] for p, _ in recs))
logU = sorted(set(p[2] for p, _ in recs))
assert (len(logZ), len(age), len(logU)) == (11, 10, 7), (len(logZ), len(age), len(logU))
table = {k: [[[None] * 7 for _ in age] for _ in logZ] for k in WANT}
for par, val in recs:
    i, j, k = logZ.index(par[0]), age.index(par[1]), logU.index(par[2])
    for name, c in idx.items():
        table[name][i][j][k] = round(math.log10(max(val[c], 1e-95)), 4)
hb = 10 ** table['Hb'][8][1][4]
print('Hb/Q at Z=0, 1 Myr, logU=-2 (Lsun):', hb, ' Ha/Hb', 10 ** (table['Ha'][8][1][4] - table['Hb'][8][1][4]),
      ' [OIII]/Hb', 10 ** (table['OIII5007'][8][1][4] - table['Hb'][8][1][4]),
      ' [NII]/Ha', 10 ** (table['NII6584'][8][1][4] - table['Ha'][8][1][4]))
json.dump({
    'provenance': 'Byler et al. 2017, ApJ 840, 44: FSPS nebular grid ZAU_ND_mist.lines (FSPS commit 53541859, MIT), '
                  'selected lines baked by tools/build/nebular/bake_nebular_lines.py. log10(L_line / Q) in Lsun per photon/s.',
    'log10ZSolar': logZ, 'ageYr': age, 'log10U': logU,
    'vacuumAngstrom': {k: lam[c] for k, c in idx.items()},
    'log10LperQ': table,
}, open(dst, 'w'))
