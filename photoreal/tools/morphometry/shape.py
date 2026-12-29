"""Shapes the older tables lack: winding, arm number, bar, clumps by size, colour, edge-on layers.

All in the galaxy's own frame (centre, axis ratio, angle, elliptical Petrosian radius Rp as
measure.py gives them) and all from observed pixels, so noise and blur bias them: compare only
stamps that went through the same conditions; prove.py measures the bias."""

import warnings

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

LN = np.linspace(np.log(0.25), np.log(1.2), 48)
PHI = np.arange(128) * 2 * np.pi / 128
P = np.linspace(-24, 24, 193)
SIZES = {"fine": (0.04, 0.08), "mid": (0.08, 0.16), "coarse": (0.16, 0.32)}  # widths, parts of Rp


def polar(image, x, y, q, pa, rp, r):
    u, v = rp * r[:, None] * np.cos(PHI), q * rp * r[:, None] * np.sin(PHI)
    c, s = np.cos(pa), np.sin(pa)
    return map_coordinates(image, [y + s * u + c * v, x + c * u - s * v], order=1, mode="nearest")


def spiral(d):
    """Log-spiral spectrum of the relative map d(ln r, phi), m = 1 to 6 by winding P (Davis et al. 2012)."""
    f = np.fft.fft(d, axis=1)[:, 1:7] / d.shape[1]
    w = np.hanning(len(LN) + 2)[1:-1]
    w /= w.sum()
    return 2 * np.abs(np.einsum("rm,rp->mp", f * w[:, None], np.exp(-1j * np.outer(LN, P))))


def shapes(stamp, seg, label, geo, sky):
    """stamp (3, 256, 256) g r i with the background off; geo: x, y, q, pa, rp; sky: noise per band."""
    with warnings.catch_warnings(), np.errstate(all="ignore"):
        warnings.simplefilter("ignore")
        return _shapes(stamp, seg, label, geo, sky)


def _shapes(stamp, seg, label, geo, sky):
    x, y, q, pa, rp = geo
    out = {}
    other = (seg != 0) & (seg != label)
    own = [np.where(other, np.nan, b) for b in stamp]
    r = own[1]
    clean = np.where(other, 0, stamp[1])
    yy, xx = np.indices(r.shape)
    c, s = np.cos(pa), np.sin(pa)
    u, v = (xx - x) * c + (yy - y) * s, -(xx - x) * s + (yy - y) * c
    rad = np.hypot(u, v / max(q, 0.1)) / rp

    # Colours of the inner third and of the outer disc, and the step between them.
    for name, m in (("in", rad < 0.35), ("out", (rad > 0.6) & (rad < 1.2)), ("all", rad < 1.2)):
        g, rr, i = (np.nansum(b[m]) for b in own)
        ok = min(g, rr, i) > 4 * max(sky) * np.sqrt(m.sum())
        out[f"gr_{name}"] = 2.5 * np.log10(rr / g) if ok else np.nan
        out[f"ri_{name}"] = 2.5 * np.log10(i / rr) if ok else np.nan
    out["gr_step"] = out["gr_out"] - out["gr_in"]
    out["ri_step"] = out["ri_out"] - out["ri_in"]

    # Structure beyond the mean profile, by size: rms in a band of widths, sky taken off, over the mean light.
    edges = np.linspace(0, 1.3, 27)
    k = np.clip(np.digitize(rad, edges) - 1, 0, 26)
    prof = np.array([np.nanmedian(r[k == j]) if np.isfinite(r[k == j]).sum() > 3 else 0 for j in range(26)])
    model = np.interp(rad, np.r_[(edges[:-1] + edges[1:]) / 2, edges[-1]], np.r_[prof, 0])
    rest = np.where(other, 0, stamp[1] - model)
    area = (rad > 0.25) & (rad < 1.0) & ~other
    off = (rad > 1.8) & (seg == 0)
    light = np.nanmean(r[area])
    for name, (a, b) in SIZES.items():
        band = gaussian_filter(rest, a * rp) - gaussian_filter(rest, b * rp)
        t = band[area]
        var = t.var() - band[off].var() if off.sum() > 500 else np.nan
        out[f"clump_{name}"] = np.sign(var) * np.sqrt(abs(var)) / light
        out[f"skew_{name}"] = np.mean((t - t.mean()) ** 3) / t.std() ** 3

    if q >= 0.3:
        rr = np.exp(LN)
        img = polar(clean, x, y, q, pa, rp, rr)
        good = polar(other.astype(float), x, y, q, pa, rp, rr) < 0.01
        base = np.nanmean(np.where(good, img, np.nan), 1)
        if np.isfinite(base).all() and good.mean() > 0.8 and (base > 0).all():
            d = np.where(good, img / base[:, None] - 1, 0)
            A = spiral(d)
            # Arms are peaks wound tighter than 45 degrees; the rest is bar, tilt and one-sided light.
            top = (A > np.roll(A, 1, 1)) & (A >= np.roll(A, -1, 1)) & (np.abs(P) > np.arange(1, 7)[:, None])
            top[:, [0, -1]] = False
            wound = np.where(top, A, 0)
            m = int(wound[1:].max(1).argmax()) + 1  # strongest of two arms and more
            j = int(wound[m].argmax())
            out["arm_number"] = m + 1
            out["arm_strength"] = wound[m, j]
            out["pitch"] = np.degrees(np.arctan((m + 1) / abs(P[j])))
            out["arm_purity"] = wound[m, j] / np.sqrt((wound.max(1) ** 2).sum())
            for n in range(6):
                out[f"wound{n + 1}"] = wound[n].max()
            # Light in the neighbouring numbers at the same winding angle: arms that differ.
            near = [np.interp(P[j] * (n + 1) / (m + 1), P, A[n]) for n in (m - 1, m + 1) if n < 6]
            out["arm_unequal"] = np.sqrt(np.mean(np.square(near))) / wound[m, j]
            smooth = gaussian_filter(d, (1.5, 3), mode=("nearest", "wrap"))[8:40]
            out["contrast"] = np.mean(np.percentile(smooth, 90, 1) - np.percentile(smooth, 10, 1))
        # Bar: a two-fold bulge of the light at one steady angle, from the centre outward.
        rb = np.linspace(0.06, 0.9, 43)
        f = np.fft.fft(polar(clean, x, y, q, pa, rp, rb), axis=1)
        a2 = 2 * np.abs(f[:, 2]) / np.maximum(np.abs(f[:, 0]), 1e-9)
        ph = np.unwrap(np.angle(f[:, 2]))
        # `bar` asks for one angle over a sixth of the radius; arms and a stretched bulge pass less often.
        z = 2 * f[:, 2] / np.maximum(np.abs(f[:, 0]), 1e-9)
        out["bar"] = max(abs(z[j : j + 8].mean()) for j in range(6, 22))
        t = int(a2[:29].argmax())
        hi = t
        while hi + 1 < len(rb) and abs(ph[hi + 1] - ph[t]) < np.radians(20) and a2[hi + 1] > 0.5 * a2[t]:
            hi += 1
        out["bar_a2"], out["bar_len"] = a2[t], rb[hi]
        out["bar_turn"] = np.degrees(np.ptp(ph[max(0, t - 6) : t + 7])) / 2

    # Disc edge: slope of ln light in the outer part against the inner part.
    mid = np.arange(0.36, 1.45, 0.12)
    pr = np.array([np.nanmean(r[abs(rad - a) < 0.06]) for a in mid])
    noise = sky[1] / np.sqrt(2 * np.pi * mid * 0.12 * rp**2 * max(q, 0.1))
    if (pr[:9] > 2 * noise[:9]).all():
        lp = np.log(pr[:9])
        out["edge"] = np.polyfit(mid[4:9], lp[4:9], 1)[0] / np.polyfit(mid[:5], lp[:5], 1)[0]

    if q < 0.4:
        # Cuts across the disc along its long axis: thickness, bend, and light missing on the mid-plane.
        xs = np.linspace(-0.9, 0.9, 19) * rp
        z = np.linspace(-0.45, 0.45, 2 * max(8, int(0.45 * rp)) + 1) * rp
        at = [y + xs[:, None] * s + z * c, x + xs[:, None] * c - z * s]
        cut, gut = (map_coordinates(np.where(other, 0, stamp[b]), at, order=1) for b in (1, 0))
        sm = gaussian_filter(cut, (1, 0))
        w = np.clip(sm, 0, None) * (sm > 0.15 * sm.max(1, keepdims=True))
        n = w.sum(1)
        if (n > 0).all():
            zc = (w * z).sum(1) / n
            sig = np.sqrt((w * (z - zc[:, None]) ** 2).sum(1) / n)
            mid = np.abs(xs) < 0.5 * rp
            bend = (zc - np.polyval(np.polyfit(xs[mid], zc[mid], 1), xs)) / rp
            a, b = bend[-3:].mean(), bend[:3].mean()
            h = np.median(sig[mid & (np.abs(xs) > 0.15 * rp)])
            out["thick"], out["warp_s"], out["warp_u"] = h / rp, abs(a - b) / 2, abs(a + b) / 2
            t, tg = cut[mid].sum(0), gut[mid].sum(0)
            zz = z - np.median(zc[mid])
            core, side = np.abs(zz) < 0.5 * h, (np.abs(zz) > 0.9 * h) & (np.abs(zz) < 1.6 * h)
            up, dn = side & (zz > 0), side & (zz < 0)
            if min(core.sum(), up.sum(), dn.sum()) and min(t[core].sum(), tg[core].sum(), t[up].sum(), t[dn].sum(), tg[side].sum()) > 0:
                # A lane lowers mid_peak and raises mid_red; mid_uneven is one side dimmed.
                out["mid_peak"] = t[core].mean() / t[side].mean()
                out["mid_red"] = 2.5 * np.log10(t[core].sum() / tg[core].sum() * tg[side].sum() / t[side].sum())
                out["mid_uneven"] = abs(np.log(t[up].mean() / t[dn].mean()))
    return out


def background(stamp):
    from astropy.stats import sigma_clipped_stats

    yy, xx = np.indices(stamp.shape[1:])
    ring = np.hypot(xx - 127.5, yy - 127.5) > 107
    st = [sigma_clipped_stats(b[ring], mask_value=0) for b in stamp.astype(float)]
    return np.array([b - s[1] for b, s in zip(stamp.astype(float), st)]), np.array([s[2] for s in st])


def full(stamp, fwhm):
    """Everything about one observed stamp (g, r, i): measure.py on r, then the shapes above."""
    from measure import central, measure

    img, sky = background(stamp)
    seg, label = central(img[1], sky[1])
    with warnings.catch_warnings(), np.errstate(all="ignore"):
        warnings.simplefilter("ignore")
        row = measure(img[1], seg, label, sky[1], fwhm)
    if row["flag"] < 4 and row["rpetro_ellip"] > 0:
        geo = [row["xc_asymmetry"], row["yc_asymmetry"], 1 - row["ellipticity_asymmetry"], row["orientation_asymmetry"], row["rpetro_ellip"]]
        row.update(shapes(img, seg, label, geo, sky))
    return row
