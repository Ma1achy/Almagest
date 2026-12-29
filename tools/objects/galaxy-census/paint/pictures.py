"""The picture sheets. python3 pictures.py <out folder> <what ...>
what: sheet:0 sheet:3 sheet:7 sheet:10 (billion years back), life, places, show"""
from __future__ import annotations
import json, pathlib, subprocess, sys, time
import numpy as np
import draw, census, film
here = pathlib.Path(__file__).parent
EXPOSURE = 4.2e-9            # one exposure for every sheet: light per kpc2 to film


def picks(mode, back, count, seed, least):
    a = json.loads(subprocess.run(["node", str(here.parent / "picks.mjs"), mode, str(back), str(count), str(seed), str(least)], check=True, capture_output=True).stdout)
    ids = np.array([(p["hi"] << 32) | p["lo"] for p in a], np.uint64)
    g = census.record(ids, [p["halo"] for p in a], [p["z"] for p in a], t=[p["t"] for p in a], infall=[np.nan if p["infall"] is None else p["infall"] for p in a], past=True)
    out = draw.rows(g)
    for r, p in zip(out, a): r["host"], r["satellite"] = p["host"], p["infall"] is not None
    return out


def reach(g):
    """Drawn radius, kpc."""
    return min((3.1 if g["bulge"] < .7 else 2.8) * g["radius"] * (1.5 if g["disturbed"] > .25 else 1), 48) + .5


def wide(g):
    """Half-width of what is marched: far past where the film sees anything."""
    return (8 if g["bulge"] > .4 else 4.6) * g["radius"] * (1.35 if g["disturbed"] > .25 else 1) + 1


def pack(radii, aspect):
    """Circles in a frame, largest first, each in the freest spot. Returns centres and frame size."""
    r = np.random.default_rng(5); o = np.argsort(-radii); area = (np.pi * radii**2).sum()
    for grow in np.arange(1.25, 3, .05):
        W = np.sqrt(area * grow * aspect); H = W / aspect; P = np.zeros((len(radii), 2)); done = []; ok = True
        for i in o:
            best = None
            q = np.stack([r.uniform(radii[i], W - radii[i], 3000) if W > 2 * radii[i] else np.full(3000, W / 2), r.uniform(radii[i], H - radii[i], 3000) if H > 2 * radii[i] else np.full(3000, H / 2)], 1)
            if done:
                gap = np.min([np.hypot(*(q - P[j]).T) - radii[j] - radii[i] for j in done], 0); k = np.argmax(np.where(gap > 0, 1 / (1 + gap), -1))
                if gap[k] <= 0: ok = False; break
            else: k = 0
            P[i] = q[k]; done.append(i)
        if ok: return P, W, H
    raise RuntimeError("no room")


def sky(H, W, seed, scale=1.0):
    """Foreground stars of our own galaxy: numbers rise 2.5 times a magnitude, colours from 3500 to 9000 K."""
    r = np.random.default_rng(seed); n = int(H * W / 2600); im = np.zeros((H, W, 3)); f = np.minimum(r.random(n) ** -.95, 400) * .035 * scale; T = r.choice([3600, 4600, 5600, 6500, 8800], n, p=[.3, .3, .22, .13, .05])
    c = np.array([film.to_rgb(draw.WAVE, 1 / draw.WAVE**3 / np.expm1(14388 / draw.WAVE / t)) for t in (3600, 4600, 5600, 6500, 8800)]); c /= c[:, 1:2]
    draw.deposit(im, r.uniform(0, W, n), r.uniform(0, H, n), f[:, None] * c[np.searchsorted([3600, 4600, 5600, 6500, 8800], T)], .55); return im


def place(img, tile, tr, x, y):
    """Lay a galaxy over what is behind it: its dust dims the sky too."""
    h, w = tile.shape[:2]; X, Y = int(round(x - w / 2)), int(round(y - h / 2)); a, b, c, d = max(Y, 0), min(Y + h, img.shape[0]), max(X, 0), min(X + w, img.shape[1])
    q = np.hypot((np.arange(w) - w / 2 + .5)[None] / (w / 2), (np.arange(h) - h / 2 + .5)[:, None] / (h / 2)); e = np.clip((1 - q) / .3, 0, 1); e = (e * e * (3 - 2 * e))[..., None]      # the frame of the tile never shows
    tile, tr = tile * e, 1 - (1 - tr) * e
    if a < b and c < d: s = (slice(a - Y, b - Y), slice(c - X, d - X)); img[a:b, c:d] = img[a:b, c:d] * tr[s] + tile[s]


def companion(g):
    """The galaxy it is about to join: same law, mass from the record's ratio, distance from the time left."""
    if not g["nextRatio"] > .08 or not g["nextT"] - g["t"] < 1.2: return None
    ids = (np.arange(24, dtype=np.uint64) * np.uint64(0x9E3779B97F4A7C15)) ^ np.uint64(int(g["id"])); z = g["z"]
    c = draw.rows(census.record(ids, g["halo"] * np.geomspace(.03, 1, 24), z, past=True)); k = min(c, key=lambda q: abs(np.log(q["stars"] / g["stars"] / g["nextRatio"])))
    k["disturbed"] = .5; left = max(.03, g["nextT"] - g["t"]); d = 14 * g["discScale"] ** .5 * (left / .3) ** .67 + 1.5 * g["discScale"]; a = 6.283 * draw.hash01(int(g["id"]) & 0xFFFFFFF, 70)[0]
    return k, min(d, 45) * np.array([np.cos(a), np.sin(a)])


def one(img, g, x, y, px, k=1.0, incl=None, ss=1, steps=56, most=1e9):
    steps += int(80 * np.clip(g["av"] - .8, 0, 1))          # a step must not cross a whole optical depth
    t, tr, s = draw.render(g, px, half=min(wide(g), most), incl=incl, ss=ss, steps=steps); place(img, t * k * EXPOSURE, tr, x, y)
    c = companion(g)
    if c: t, tr, _ = draw.render(c[0], px, half=min(wide(c[0]), most), ss=ss, steps=steps); place(img, t * k * EXPOSURE, tr, x + c[1][0] / px, y + c[1][1] / px)
    return s


def finish(img, path, labels=(), title=None, bar=None, small=()):
    from PIL import Image, ImageDraw
    u, _ = film.develop(img, exposure=1.0, share=.03, sat=1.75); im = Image.fromarray(u); d = ImageDraw.Draw(im)
    for x, y, t in labels: d.text((x, y), t, font=film.font(15), fill=(168, 172, 180), anchor="mm")
    for x, y, t, s in small: d.text((x, y), t, font=film.font(s), fill=(222, 224, 228))
    if title: d.text((44, 30), title[0], font=film.font(38), fill=(240, 240, 240)); d.text((46, 82), title[1], font=film.font(21), fill=(170, 174, 182))
    if bar: h = img.shape[0] - 44; d.line([(46, h), (46 + bar[0], h)], fill=(235, 235, 235), width=3); d.text((46, h - 34), bar[1], font=film.font(20), fill=(235, 235, 235))
    path.parent.mkdir(parents=True, exist_ok=True); im.save(path)
    half = img[:img.shape[0] // 2 * 2, :img.shape[1] // 2 * 2]; half = half.reshape(half.shape[0] // 2, 2, half.shape[1] // 2, 2, 3).mean((1, 3)); s = float(half.max()) / 6e4
    np.savez_compressed(str(path)[:-4] + "_linear.npz", rgb=(half / s).astype(np.float16), scale=s); print(path.name, im.size, flush=True)


def num(m): return f"{m / 10 ** int(np.log10(m)):.0f}·10{str(int(np.log10(m))).translate(str.maketrans('0123456789', '⁰¹²³⁴⁵⁶⁷⁸⁹'))}"


def sheet(gs, path, title, W=3400, H=2125, top=120, labels=True):
    rr = np.array([reach(g) for g in gs]) * 1.03 + .8; P, w, h = pack(rr, W / (H - top)); px = w / W; img = sky(H, W, 3)
    for g, (x, y) in sorted(zip(gs, P), key=lambda q: q[0]["radius"]): one(img, g, x / px, y / px + top, px)
    lab = [(x / px, (y + r) / px + top - 12, f"{g['kind']}, {num(g['stars'])}") for g, (x, y), r in zip(gs, P, rr)] if labels else []
    finish(img, path, lab, title, (20 / px, "20 kpc (65,000 light years)"))


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1])
    for what in sys.argv[2:]:
        t0 = time.time(); k, _, v = what.partition(":")
        if k == "sheet":
            b = int(v); gs = picks("true", b, 48, 20 + b, 8.0)
            sheet(gs, out / f"sheet_{b:02d}_gyr_back.png", (("Today" if b == 0 else f"{b} billion years ago") + ": 48 galaxies drawn at random", "In proportion to nature, above 10⁸ Suns of stars. One scale, one exposure in every sheet. Labels: kind, mass in Suns."))
        if k == "show": sheet(picks("show", 0, 30, 5, 9.0), out / "showcase.png", ("Showcase: today's galaxies, interesting ones more often", "The Surprise button's weight. Every one is still a galaxy of the census."))
        if k == "places":
            W, H = 3400, 1700; img = sky(H, W, 4); lab, small = [], []
            for j, m in enumerate(("cluster", "empty")):
                gs = picks(m, 0, 26, 31, 9.0); rr = np.array([reach(g) for g in gs]) * 1.03 + .8
                if j == 0: packs = []
                packs.append((gs, rr, *pack(rr, (W / 2 - 40) / (H - 130))))
            px = max(p[3] for p in packs) / (W / 2 - 40)
            for j, (gs, rr, P, w, h) in enumerate(packs):
                P = P * (W / 2 - 40) * px / w                       # one scale for both halves
                for g, (x, y) in sorted(zip(gs, P), key=lambda q: q[0]["radius"]): X, Y = x / px + j * (W / 2 + 40), y / px + 130; one(img, g, X, Y, px); lab.append((X, Y + reach(g) / px + 8, f"{g['kind']}, {num(g['stars'])}"))
            finish(img, out / "cluster_and_empty.png", lab, ("Left: a cluster of 3·10¹⁴ Suns.   Right: an empty region.", "26 galaxies at random from each, above 10⁹ Suns of stars. One scale."), (20 / px, "20 kpc"))
        if k == "group":                       # one halo with all it holds, everything at its true size and distance
            gs = picks("group", 0, 400, int(v or 12), 7.8); W, H = 3400, 2125; host = max(gs, key=lambda g: g["halo"] if not g["satellite"] else 0); r200 = 200 * (host["halo"] / 8e11) ** (1 / 3) * .98
            px = .72 * r200 / H; img = sky(H, W, 7); lab = []
            for g in sorted(gs, key=lambda q: q["radius"]):
                s = int(g["id"]) & 0xFFFFFFF; q = np.zeros(3)
                if g["satellite"]:             # radius from a dark halo's own profile (concentration 5), any direction
                    x = np.linspace(.02, 1, 400) * 5; m = np.log1p(x) - x / (1 + x); R = r200 * np.interp(draw.hash01(s, 71)[0], m / m[-1], x / 5); c = 2 * draw.hash01(s, 72)[0] - 1; a = 6.283 * draw.hash01(s, 73)[0]; q = R * np.array([np.sqrt(1 - c * c) * np.cos(a), np.sqrt(1 - c * c) * np.sin(a), c])
                X, Y = W / 2 + q[0] / px, H / 2 + 60 + q[1] / px
                if -80 < X < W + 80 and -80 < Y < H + 80: one(img, g, X, Y, px)
            n = sum(g["stars"] > 1e9 for g in gs)
            finish(img, out / "group.png", [], ("A group of galaxies, at true sizes and distances", f"The inner part of one halo of 2.5·10¹³ Suns today. It holds {len(gs)} galaxies in all, {n} above 10⁹ Suns of stars."), (100 / px, "100 kpc (326,000 light years)"))
        if k == "pairs":                       # those about to join, in the share nature has them
            W, H = 3400, 1700; img = sky(H, W, 8); small = []; px = 95 / (W / 4)
            for j, b in enumerate((0, 8)):
                q = subprocess.run(["node", str(here.parent / "picks.mjs"), "pairs", str(b), "1", "1", "10"], check=True, capture_output=True, text=True).stderr.strip().split()[-1]
                gs = [g for g in picks("pairs", b, 40, 40 + b, 10.0) if .08 < g["nextT"] - g["t"] < 1.2][:4]
                for i, g in enumerate(gs):
                    x, y = (i + .5) * W / 4, (j + .5) * (H - 190) / 2 + 130; k_, d = companion(g); one(img, g, x - d[0] / px / 2, y - d[1] / px / 2, px)
                    small += [(x - 390, y + 330, f"{num(g['stars'])} and {num(k_['stars'])} Suns, joined in {1000 * (g['nextT'] - g['t']):.0f} million years", 19)]
                small += [(46, j * (H - 130) / 2 + 135, f"{'Today' if b == 0 else '8 billion years ago'}: {q} in 100 galaxies above 10¹⁰ Suns", 26)]
            finish(img, out / "pairs.png", [], ("Pairs about to join", "Partners of at least a quarter of the mass, within 1.2 billion years of joining. One scale, one exposure."), (20 / px, "20 kpc"), small)
        if k == "life":
            ages = [1.5, 2.5, 3.5, 5, 7, 9, 11.5, 13.79]; W, H = 3400, 1560; ids = np.arange(1, 400, dtype=np.uint64) * np.uint64(0x9E3779B97F4A7C15)
            now = draw.rows(census.record(ids, 1.4e12, 0., past=False)); mid = [i for i, g in enumerate(now) if "spiral" in g["kind"] and 10.55 < np.log10(g["stars"]) < 10.8 and g["bulge"] < .35]
            i = mid[int(v or 0)]; px = 13 * 4 / W * 2.7; img = sky(H, W, 6); lab = []; small = []
            for n, t in enumerate(ages):
                g = draw.rows(census.record(ids[i:i + 1], 1.4e12, 0., t=t, past=True))[0]; x, y = (n % 4 + .5) * W / 4, (n // 4 + .5) * (H - 150) / 2 + 130
                one(img, g, x, y, px, incl=48, most=500 * px); small += [(x - 390, y + 235, f"{t if t < 13.7 else 'Today, 13.8'} billion years", 24), (x - 390, y + 268, f"{num(g['stars'])} Suns of stars, {g['sfr']:.1f} new a year, {100 * (g['hi'] + g['h2']) / (g['hi'] + g['h2'] + g['stars']):.0f}% gas, {g['kind']}", 17)]
            finish(img, out / "one_life.png", [], ("One galaxy through its life", "The same name, asked at eight ages. One scale, one exposure, one angle."), (10 / px, "10 kpc"), small)
        print(what, f"{time.time() - t0:.0f} s", flush=True)
