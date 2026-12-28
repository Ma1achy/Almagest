"""The lit edge of a cloud as the engine reads it: python3 tools/studies/nebula-lab/edge.py WORKDIR
Writes the tables of tools/studies/objects/molecules/scene.py (gas light by the exact solvers) to src/engine/render/nebulae/edge/map.json, with the levels of the old
pictures and a small case for the test (64 pixels, 2 planes: every light in twelve places). Needs numba; about a minute."""
import base64, json, os, sys
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(here, "../objects/molecules"))
import scene as S, sheets as s, bands as bd
out = sys.argv[1]; os.makedirs(out, exist_ok=True); G = lambda a: [float("%.8g" % x) for x in np.asarray(a, float).ravel()]
def pack(tab, enc):
    scale = tab.reshape(-1, tab.shape[-1]).max(0); T = s.ENC[enc][0](tab / np.maximum(scale, 1e-300)).astype("<f4"); return dict(size=list(tab.shape), enc=enc, scale=G(scale), b64=base64.b64encode(T.tobytes()).decode())
t = S.tables(); um = np.array([bd.CURVES[b][0].mean() for b in S.LINE_BANDS]); star = np.array([S.star_nu(u) for u in um]); alb = np.where(um < 1, .62, np.where(um < 2.5, .25, 0.)); alb[S.LINE_BANDS.index("h2.line")] = 0
grid = lambda g: [float(g[0]), float(g[1] - g[0]), len(g)]
W = 400; r = S.run(W, 8); r["I"][False].astype("<f4").tofile(f"{out}/edge-lines.f32"); r["R"][False].astype("<f4").tofile(f"{out}/edge-radio.f32"); r["Av"].astype("<f4").tofile(f"{out}/edge-av.f32")
I, R = r["I"][False].astype(float), r["R"][False].astype(float)
level = [np.percentile(I[..., b], 98 if n == "jwst.miri.f770w" else 97.5) for b, n in enumerate(S.LINE_BANDS)] + [np.percentile(R[..., b], 98) for b in range(6)]
q = S.run(64, 2); at = [(j, i) for j in (4, 14, 24, 33) for i in (9, 30, 52)]
json.dump(dict(bands=S.LINE_BANDS, um=G(um), kext=G(S.KEXT), star=G(star), albedo=G(alb), left=G(S.SRC.left), rows=grid(S.AX.rows), u=grid(S.AX.u), v=grid(S.AX.v), gt=[grid(g) for g in S.GT], ht=[grid(g) for g in S.HT],
  neb=pack(t["neb"], "sqrt"), co=pack(t["co"], "sqrt"), hco=pack(t["hco"], "sqrt"), hot=pack(t["hot"], "log"), casc=pack(t["casc"], "sqrt"), du=G(S.DU), db=G(np.log(S.DB + 1e-60)), dust=[bool(S.DB[0, :, b].any()) for b in range(len(S.LINE_BANDS))], level=G(level),
  test=dict(at=at, lines=G([q["I"][False][p] for p in at]), radio=G([q["R"][False][p] for p in at]), av=G([q["Av"][p] for p in at]))), open(os.path.join(here, "../../../src/engine/render/nebulae/edge/map.json"), "w"), separators=(",", ":"))
