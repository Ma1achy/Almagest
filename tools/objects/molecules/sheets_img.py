"""Picture sheets from out/main.npz, out/exact.npz and out/clumps.npz: python sheets_img.py outdir"""
import sys
import numpy as np
import scene as S, develop as d
O = sys.argv[1]; b = S.LINE_BANDS.index; F2, F3, F1, F7 = (b(k) for k in ("jwst.nircam.f212n", "jwst.nircam.f335m", "jwst.nircam.f187n", "jwst.miri.f770w"))
def sky(z, kext, I, faint, star=60.):
    """Background stars and the lighting star, in units of the picture's own exposure (set per band)."""
    H, W = z["Av"].shape; o = d.stars((H, W), z["Av"], kext) * faint; x, y = z["pos"][:2]; o[int(y), int(x)] += star; return o
def expose(I, ref, w): return I / np.percentile(I[..., ref], 97.5) * np.asarray(w)
def visible(I): return expose(I[..., :3].astype(float), 1, (6.5, .5, 1.5))          # [S II], H-alpha, [O III] to red, green, blue
def h2only(I): return I[..., b("h2.line")].astype(float)
def near(I): J = np.stack([I[..., F3], h2only(I), I[..., F1]], -1).astype(float); return J / np.percentile(J.reshape(-1, 3), 97.5, 0) * (.8, .75, .8)
def one(I, tint): J = np.asarray(I, float)[..., None] / np.percentile(I, 98) * 1.1; return J * np.asarray(tint)
def radio(R, ref=None): J = np.stack([R[..., 0], R[..., 2], R[..., 3]], -1).astype(float); q = np.percentile((J if ref is None else np.stack([ref[..., 0], ref[..., 2], ref[..., 3]], -1)).reshape(-1, 3), 98, 0); return J / q * (.85, .8, .9)
def main():
    z = np.load("out/main.npz"); I, R = z["I"], z["R"]; k = S.KEXT
    d.save(d.film(d.glare(visible(I) + sky(z, k[:3], I, .5, 2500))), f"{O}/edge-visible.png", "Visible, narrow filters: [S II] red, H-alpha green, [O III] blue")
    d.save(d.film(d.glare(near(I) + sky(z, k[[F3, F2, F1]], I, .35, 1200))), f"{O}/edge-near-infrared.png", "Near infrared: PAH 3.3 um red, H2 2.12 um line green, Paschen-alpha blue")
    d.save(d.film(d.glare(one(h2only(I), (.75, 1., .8)) + sky(z, k[[F2] * 3], I, .3, 900))), f"{O}/edge-h2.png", "H2 1-0 S(1) line at 2.12 um alone")
    d.save(d.film(d.glare(one(I[..., F7], (1., .72, .45)) + sky(z, k[[F7] * 3], I, .02, 60))), f"{O}/edge-pah.png", "F770W: PAH bands at 6.2 to 8.6 um")
    d.save(d.film(radio(R)), f"{O}/edge-radio.png", "Radio: CO 1-0 red, HCO+ 1-0 green, free-free 10 GHz blue")
    x, y = 640, 380; d.save(np.repeat(np.repeat(d.film(d.glare(near(I)))[y:y + 338, x:x + 600], 2, 0), 2, 1), f"{O}/edge-near-crop.png", "Near view, pixels doubled: Paschen-alpha skin, then H2 and PAH, then the shielded cloud")
    H, W = I.shape[:2]; q = lambda a: a[:H // 2 * 2, :W // 2 * 2].reshape(H // 2, 2, W // 2, 2, -1).mean((1, 3)); far = [d.film(d.glare(f, .1, .5)) for f in (q(visible(I)), q(near(I)), q(one(I[..., F7], (1., .72, .45))), q(radio(R)))]; d.save(np.concatenate([np.concatenate(far[:2], 1), np.concatenate(far[2:], 1)]), f"{O}/edge-far.png", "Far view: visible, near infrared, 7.7 um, radio")
def check():
    z = np.load("out/exact.npz"); rows = []
    import sheets as sh
    for name, f, a, bb in (("visible", lambda I: visible(I), z["Ix"], z["I"]), ("near infrared", lambda I: (lambda J: J / np.percentile(J.reshape(-1, 3), 97.5, 0) * .8)(I[..., [F3, F2, F1]].astype(float)), z["Ix"], z["I"]), ("radio", lambda R: radio(R, z["Rx"]), z["Rx"], z["R"])):
        e, t = a.astype(float), bb.astype(float)
        if name == "radio": x, y = f(e), f(t)
        else:
            idx = [0, 1, 2] if name == "visible" else [F3, F2, F1]; g = f(e); scale = np.median(g / np.maximum(e[..., idx], 1e-300), (0, 1)); x, y = g, t[..., idx] * scale
        X, Y = d.film(x), d.film(y); D = np.abs(d.srgb(X) - d.srgb(Y)) * 30; de = np.linalg.norm(sh.lab(X) - sh.lab(Y), axis=-1); rel = np.abs(y / np.maximum(x, 1e-9) - 1)[x > .02]
        s = f"{name}: colour difference median {np.median(de):.2f}, 99 % {np.percentile(de, 99):.2f}, largest {de.max():.2f}; light 99 % within {np.percentile(rel, 99) * 100:.1f} %; total light {(y.sum() / x.sum() - 1) * 100:+.2f} %"; print(s, flush=True)
        for q, im, l in (("exact", X, "exact solvers"), ("table", Y, "tables"), ("difference-x30", np.where(D > .04045, ((D + .055) / 1.055) ** 2.4, D / 12.92), "difference of the finished pictures, raised 30 times")): d.save(im, f"{O}/check-{name.replace(' ', '-')}-{q}.png", f"{name}: {l}")
        rows.append(np.concatenate([X, Y, np.clip(np.where(D > .04045, ((D + .055) / 1.055) ** 2.4, D / 12.92), 0, 1)], 1))
    d.save(np.concatenate(rows)[::2, ::2], f"{O}/check-sheet.png", "Exact, tables, difference x 30. Rows: visible, near infrared, radio")
def clumps():
    z = np.load("out/clumps.npz"); e = z["exact"][..., :3].astype(float); k = .5 / np.percentile(e, 97, (0, 1)); up = lambda a: np.repeat(np.repeat(a[..., :3], 32, 0), 32, 1); p = [d.film(v * k) for v in (e, up(z["truth"]), up(z["mean"]), up(z["factor"]), up(z["spread"]))]
    t, q = p[1], p[4]; D = np.abs(d.srgb(q) - d.srgb(t)) * 5; D = np.clip(np.where(D > .04045, ((D + .055) / 1.055) ** 2.4, D / 12.92), 0, 1); from PIL import Image, ImageDraw, ImageFont
    im = Image.new("RGB", (2048 + 8, 3 * 584), (60, 60, 60)); f = ImageFont.load_default(size=24); dr = ImageDraw.Draw(im)
    for n, (a, l) in enumerate(((p[0], "every clump, exact"), (t, "the same, averaged over samples: the truth"), (q, "spread axis, one read a sample"), (D, "spread axis minus truth, raised 5 times"), (p[2], "mean density"), (p[3], "mean density x clumping factor"))):
        x, y = n % 2 * 1032, n // 2 * 584; im.paste(Image.fromarray((np.clip(d.srgb(a), 0, 1) * 255 + .5).astype(np.uint8)), (x, y)); dr.rectangle((x, y, x + 24 + dr.textlength(l, font=f), y + 40), fill=(0, 0, 0)); dr.text((x + 12, y + 6), l, fill=(235, 235, 235), font=f)
    im.save(f"{O}/clumps.png")
if __name__ == "__main__":
    for f in sys.argv[2:] or ("main", "check", "clumps"): globals()[f]()
