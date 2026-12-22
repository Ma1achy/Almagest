"""Bakes src/photometric/physics/data/element-emissivity.{u16,json}.

  python3 bake_emissivity.py ATOMDB.npz CHIANTI.npz CHIANTI_IONEQ GAUNT_DIR OUT_DIR

The two .npz files come from atomdb_table.py and chianti_lines.py. AtomDB is
used throughout, except for cobalt and zinc: it lists 0 and 534 lines of them
(tens of thousands for their neighbours), so those lines are CHIANTI's. APEC's continuum starts at 1.5 eV; the
bins below hold free-free, from the Gaunt factors of van Hoof et al. 2014
(MNRAS 444, 420; files gauntff_merged_Z*.dat) and the ion fractions of
CHIANTI. Recombination and two-photon light below 1.5 eV is left out. No raw
file goes into the repository.
"""
import json
import sys
import numpy as np
from emissivity_grid import LOGT, EDGES, KB_EV, SYMBOLS, DLN, E_LO, N_E

LOG_LO, LOG_HI = -36.0, -16.0     # erg cm^3 s^-1 per bin; below is zero
FIRST = 1.5                       # eV, where APEC's continuum starts
FF0 = 6.8422e-38                  # Rybicki & Lightman Eq. 5.14b, cgs
RY_K = 157887.5                   # Rydberg / k, K
EV_HZ = 2.417989e14


def ioneq(path):
    f = open(path)
    nt, _ = map(int, f.readline().split())
    head = f.readline()
    t = np.array([float(head[6 * i:6 * i + 6]) for i in range(nt)])
    out = np.zeros((30, 31, nt))
    for r in f:
        if r[:3].strip() == '-1':
            break
        out[int(r[:3]) - 1, int(r[3:6]) - 1] = [float(r[6 + 10 * i:16 + 10 * i]) for i in range(nt)]
    return t, out


class Gaunt:
    def __init__(self, path):
        rows = [r.split('#')[0].split() for r in open(path)]
        rows = [r for r in rows if r]
        self.ng, self.nu = int(rows[1][0]), int(rows[1][1])
        self.g0, self.u0, self.d = (float(rows[i][0]) for i in (2, 3, 4))
        self.v = np.log(np.array([[float(x) for x in r] for r in rows[6:6 + self.nu]]))
        assert self.v.shape == (self.nu, self.ng), self.v.shape

    def __call__(self, lg, lu):
        x, y = (lg - self.g0) / self.d, np.clip((lu - self.u0) / self.d, 0, self.nu - 1.001)
        i, j = int(x), y.astype(int)
        a, b = x - i, y - j
        v = self.v
        return np.exp((1 - b) * ((1 - a) * v[j, i] + a * v[j, i + 1]) + b * ((1 - a) * v[j + 1, i] + a * v[j + 1, i + 1]))


def free_free(ion_path, gaunt_dir):
    tt, f = ioneq(ion_path)
    mid = np.sqrt(EDGES[1:] * EDGES[:-1])
    g = [Gaunt(f'{gaunt_dir}/gauntff_merged_Z{z:02d}.dat') for z in range(1, 31)]
    out = np.zeros((30, len(LOGT), N_E))
    for j, lt in enumerate(LOGT):
        T, k = 10 ** lt, np.argmin(np.abs(tt - lt))
        x = mid / (KB_EV * T)
        base = FF0 / np.sqrt(T) * np.exp(-np.minimum(x, 700)) * np.diff(EDGES) * EV_HZ
        per = [q * q * base * g[q - 1](np.log10(q * q * RY_K / T), np.log10(x)) for q in range(1, 31)]
        for z in range(30):
            for q in range(1, z + 2):
                if f[z, q, k] > 0:
                    out[z, j] += f[z, q, k] * per[q - 1]
    return out


def main(src, chianti, ion_path, gaunt_dir, dest):
    a = np.load(src)
    ff = free_free(ion_path, gaunt_dir)
    line = a['line'].copy()
    for z in (27, 30):
        line[z - 1] = np.load(chianti)['lines'][z - 1]
    low = EDGES[1:] <= FIRST * 1.02
    s = np.flatnonzero(~low)[0]
    for lt in (5, 6, 6.3, 7, 8):
        j = np.argmin(np.abs(LOGT - lt))
        print(f'logT {lt}: APEC continuum over free-free at the 1.5 eV join, H He O Fe',
              *(f"{a['cont'][z, j, s] / ff[z, j, s]:.2f}" for z in (0, 1, 7, 25)))
    table = line + np.where(low, ff, a['cont'])
    q = np.zeros(table.shape, '<u2')
    ok = table > 10 ** LOG_LO
    assert table.max() < 10 ** LOG_HI
    q[ok] = 1 + np.round((np.log10(table[ok]) - LOG_LO) / (LOG_HI - LOG_LO) * 65534)
    q.tofile(f'{dest}/element-emissivity.u16')
    json.dump({
        'source': 'AtomDB 3.1.3 (APEC; Smith et al. 2001, Foster et al. 2012), collisional ionisation equilibrium, low density; cobalt and zinc lines from CHIANTI 11.0.2; free-free below 1.5 eV from van Hoof et al. 2014 and CHIANTI 11.0.2 ion fractions',
        'units': 'erg cm^3 s^-1 per n_e n_H in each energy bin, element at n_X / n_H = 1',
        'order': 'element, temperature, energy; uint16 little endian; 0 = zero, else log10 = logLo + (v - 1) / 65534 (logHi - logLo)',
        'elements': [x.capitalize() for x in SYMBOLS],
        'logT0': float(LOGT[0]), 'dLogT': 0.1, 'nT': len(LOGT), 'eLoEv': E_LO, 'dLnE': DLN, 'nE': N_E,
        'logLo': LOG_LO, 'logHi': LOG_HI,
    }, open(f'{dest}/element-emissivity.json', 'w'), indent=1)
    print('bytes', q.nbytes)


if __name__ == '__main__':
    main(*sys.argv[1:])
