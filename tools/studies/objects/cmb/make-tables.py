"""What the old solver finds, as the small table that the page reads (src/kinds/cosmos/early-universe/tables.bin).

background.py, boltzmann.py and field.py are those of cloud/cmb 517aead3a, unchanged. They need numpy, scipy and numba; nothing of them runs on the page.
usage: python3 tools/studies/objects/cmb/make-tables.py [out]      about a minute; the solver's own answers are kept in cache/
"""
import os
import struct
import sys
import numpy as np
import background as bg
import boltzmann as bz
import field as f

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "../../../../src/kinds/cosmos/early-universe/tables.bin")
rows = []


def put(name, a, wide=False):
    rows.append((name, np.ascontiguousarray(a, "<f8" if wide else "<f4")))


def fixed_sign(U, V):
    """The two factors of a singular value share a sign that the library chooses: the largest of U is made positive."""
    s = np.sign(U[np.arange(len(U)), np.abs(U).argmax(1)])
    return U * s[:, None], V * s[:, None]


def split(name, ks, x, S, bands, tol, top=12):
    for b in bands:
        U, V = fixed_sign(*f.split_time(ks, x, S, b, tol, top))
        put(f"{name}{b}U", U)
        put(f"{name}{b}V", V)


ks, x, st, se = bz.sources()
y = bz.modes()[2]
z = np.expm1(-x)
put("lk", np.log(ks), True)
put("x", x, True)
put("chi", bg.ETA0 - np.interp(x, bg.X, bg.ETA), True)
put("cosmos", [bg.H0, bg.OM, bg.OR, bg.OL, bg.T0], True)
put("primal", [bg.AS, bg.KP, bg.NS], True)


def ranged(name, S, ranges, deepest):
    for i, (z0, z1, top) in enumerate(ranges):
        m = np.flatnonzero((z >= z0) & (z <= z1))
        assert (np.diff(m) == 1).all()
        put(f"{name}{i}x", [m[0], len(m)], True)
        split(f"{name}{i}", ks, x[m], S[:, m], range(min(top, deepest) + 1), 4e-3)


# sky.py: temperature, psi_e, lens_potential
ranged("T", st, ((600, 1700, 9), (150, 600, 3), (0, 150, 2)), 7)
ranged("E", se / ks[:, None] ** 2, ((600, 1700, 9), (0.5, 20, 2)), 7)
r = bg.ETA0 - np.interp(x, bg.X, bg.ETA)
cs = float(bg.chi(1090.0))
w = np.where((r < cs) & (r > 1), (cs - r) / (cs * np.maximum(r, 1)), 0) / bg.hub(x)
ranged("L", -(y[:, :, 1] - y[:, :, 0]) * w, ((0.02, 1080, 3),), 3)

# sky.py random_rest: the power that noise bands 0..5 do not hold
a, b = bz.spectra(), bz.band_spectra(5)
l = np.arange(1536)
u = np.zeros(1536)
u[2:] = 2 * np.pi / (l[2:] * (l[2:] + 1)) / (bg.T0 * 1e6) ** 2
c = np.zeros(1536)
c[2:] = (a["TT"] - b["TT"])[:1534] * u[2:]
put("restTT", np.maximum(c, 0), True)

# layer.py: bake and opacity_table
Z0, Z1 = 520.0, 2100.0
m = np.flatnonzero((z > Z0 * 0.96) & (z < Z1 * 1.04))
xs, zs = x[m], z[m]
sl = np.gradient(np.log(bg.x_relic(zs)), np.log1p(zs))
fields = [(y[:, :, 2] + y[:, :, 1])[:, m], y[:, m, 7] + sl * y[:, m, 2], y[:, m, 6] / ks[:, None]]
scale = [1.0, 0.1, 0.03]
S = np.concatenate([q * s for q, s in zip(fields, scale)], 1)
put("B0x", [m[0], len(m)], True)
for band in range(8):
    U, V = fixed_sign(*f.split_time(ks, np.arange(S.shape[1]) * 0.003, S, band, 0.02, top=9))
    put(f"B0{band}U", U)
    put(f"B0{band}V", V / np.repeat(scale, len(m)))
R0, R1, RS = float(bg.chi(Z0)), float(bg.chi(Z1)), float(bg.chi(1090.6))
rr = np.linspace(R0 - 400, R1 + 40, 2400)
zr = bg.z_at_chi(rr)
put("kappa", np.log(bg.NH0 * bg.x_relic(zr) * bg.SIGT * bg.MPC * (1 + zr) ** 2))
put("layer", [R0, R1, RS, rr[0], rr[1] - rr[0]], True)
# ln(1+z) and age (Gyr) at even distances from home, to behind the layer
far = np.linspace(0, float(bg.chi(2600.0)), 4096)
put("far", [far[1]], True)
put("lnz", np.log1p(bg.z_at_chi(far)))
put("lnage", np.log(bg.age(bg.z_at_chi(far))))

with open(OUT, "wb") as o:
    o.write(struct.pack("<I", len(rows)))
    for name, v in rows:
        o.write(name.encode().ljust(8, b"\0") + struct.pack("<II", v.itemsize, v.ndim) + struct.pack(f"<{v.ndim}I", *v.shape) + v.tobytes())
print(os.path.getsize(OUT), "bytes,", len(rows), "rows")

if len(sys.argv) < 2 or len(sys.argv) > 2:
    # two rows that the page's own thread reads
    import base64
    import json
    text = lambda a: base64.b64encode(np.ascontiguousarray(a, "<f4").tobytes()).decode()
    d = np.linspace(0, float(bg.chi(2600.0)), 2048)
    json.dump({"from": float(rr[0]), "step": float(rr[1] - rr[0]), "lnKappa": text(np.log(bg.NH0 * bg.x_relic(zr) * bg.SIGT * bg.MPC * (1 + zr) ** 2)),
               "farStep": float(d[1]), "lnZ": text(np.log1p(bg.z_at_chi(d)))}, open(sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "../../../../src/kinds/cosmos/early-universe/background/far.json"), "w"))
