"""AtomDB 3.1.3 (APEC) lines and continuum on the grid of emissivity_grid.py.

  python3 atomdb_table.py APEC_DIR OUT.npz

Per element at abundance 1 (element per hydrogen): erg cm^3 s^-1 per n_e n_H
in each energy bin. APEC's files carry Anders & Grevesse (1989) abundances,
which are divided out. FITS binary tables are read directly with numpy.
"""
import sys
import numpy as np
from emissivity_grid import LOGT, EDGES, KB_EV, SYMBOLS

# Anders & Grevesse 1989, H to Zn.
AG89 = 10 ** (np.array([12, 10.99, 1.16, 1.15, 2.6, 8.56, 8.05, 8.93, 4.56, 8.09, 6.33, 7.58, 6.47, 7.55, 5.45, 7.21, 5.5,
                        6.56, 5.12, 6.36, 3.10, 4.99, 4.00, 5.67, 5.39, 7.67, 4.92, 6.25, 4.21, 4.60]) - 12)
FMT = {'E': '>f4', 'J': '>i4', 'P': '>i4', 'D': '>f8'}


def hdus(path):
    f = open(path, 'rb')
    while True:
        h = {}
        while True:
            b = f.read(2880)
            if len(b) < 2880:
                return
            cards = [b[i:i + 80].decode('ascii', 'replace') for i in range(0, 2880, 80)]
            for c in cards:
                if c[8:10] == '= ':
                    v = c[10:]
                    h[c[:8].strip()] = v.split("'")[1].strip() if v.lstrip().startswith("'") else v.split('/')[0].strip()
            if any(c.startswith('END     ') for c in cards):
                break
        n = [int(h[f'NAXIS{i + 1}']) for i in range(int(h['NAXIS']))]
        size = (abs(int(h['BITPIX'])) // 8 * int(np.prod(n)) if n else 0) + int(h.get('PCOUNT', 0))
        data = f.read((size + 2879) // 2880 * 2880)
        if h.get('XTENSION') != 'BINTABLE':
            continue
        fields = []
        for i in range(int(h['TFIELDS'])):
            t = h[f'TFORM{i + 1}'].lstrip('1')
            fields.append((h[f'TTYPE{i + 1}'], FMT[t[0]], (2,)) if t[0] == 'P' else (h[f'TTYPE{i + 1}'], FMT[t[0]]))
        rows = np.frombuffer(data, np.dtype(fields), n[1])
        yield h, rows, data[n[0] * n[1]:]


def curve(x, y, edges):
    """Integral of a piecewise-linear photon spectrum times energy over each bin (keV in, erg out)."""
    if len(x) < 2:
        return np.zeros(len(edges) - 1)
    e = np.unique(np.concatenate([x, edges]))
    f = np.interp(e, x, y, left=0, right=0) * e
    c = np.concatenate([[0], np.cumsum(0.5 * (f[1:] + f[:-1]) * np.diff(e))])
    return np.diff(np.interp(edges, e, c)) * 1.602177e-9


def main(root, dest):
    kev = EDGES / 1e3
    line, cont, tops = np.zeros((30, len(LOGT), len(EDGES) - 1)), np.zeros((30, len(LOGT), len(EDGES) - 1)), {}
    kt, low = None, []
    for which in ('line', 'coco'):
        n = -1
        for h, r, heap in hdus(f'{root}/apec_v3.1.3_{which}.fits'):
            if h['EXTNAME'] == 'PARAMETERS':
                kt = r['kT'] * 1e3 / KB_EV
                continue
            n += 1
            j = np.flatnonzero(np.abs(LOGT - np.log10(kt[n])) < 0.005)
            if not len(j):
                continue
            j = j[0]
            if which == 'line':
                ev = 12398.42 / r['Lambda']
                k = np.searchsorted(EDGES, ev) - 1
                ok = (k >= 0) & (k < len(EDGES) - 1)
                z = r['Element'] - 1
                e = r['Epsilon'].astype(float) * ev * 1.602177e-12 / AG89[z]
                np.add.at(line, (z[ok], j, k[ok]), e[ok])
                tops[f'l{j}'] = np.stack([r['Lambda'], z + 1, r['Ion'], e]).astype(np.float64)
            else:
                for q in r:
                    z = q['Z'] - 1
                    get = lambda c: np.frombuffer(heap, '>f4', q[c][0], q[c][1]).astype(float)
                    x = get('E_Cont'); low.append(x.min() if len(x) else 9)
                    cont[z, j] += curve(x, get('Continuum'), kev) / AG89[z]
                    # The pseudo-continuum is the sum of lines too weak to list.
                    line[z, j] += curve(get('E_Pseudo'), get('Pseudo'), kev) / AG89[z]
    print('continuum starts at', min(low) * 1e3, 'eV')
    np.savez_compressed(dest, line=line, cont=cont, **tops)


if __name__ == '__main__':
    main(*sys.argv[1:])
