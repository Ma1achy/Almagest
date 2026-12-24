#!/usr/bin/env python3
"""galaxy_dust_metrics.py -- dust-structure metrics comparable between procedural galaxy renders and
telescope images.

usage:
  galaxy_dust_metrics.py --geometry galaxy_dust_geometry.json [names...]      metrics + summary table
  galaxy_dust_metrics.py --geometry G.json --fit NAME                          ellipse moments helper
  galaxy_dust_metrics.py --geometry G.json --preview NAME                      deprojected preview PNGs
  galaxy_dust_metrics.py --selftest                                            synthetic convention tests

Geometry JSON: {"scale": 400, "images": {NAME: {...}}} with per image
  path      image file (absolute, or relative to the JSON)
  role      "ref" | "render"; "range": false keeps a ref out of the real-galaxy range
  centre    [x, y] galaxy centre in original pixels (y down)
  pa        line of nodes (disc major axis) in the image, degrees counter-clockwise from +x AS DISPLAYED
  incl      inclination in degrees (0 = face-on)
  r25       disc radius (R25 or visible disc edge) along the major axis, original pixels
  bar_pa    bar major axis in the image (projected), same convention as pa; omit/null if unbarred
  bar_len   bar half-length in original pixels measured along the projected bar
  rot       optional +1 / -1 rotation sense in the deprojected frame (+1 = counter-clockwise as shown);
            default: from the arm winding assuming trailing arms
  bar_range false keeps a ref's bar-lane numbers out of the real range (failed / implausible trace)
  crop      optional [x0, y0, x1, y1] (original pixels) to decode only part of a huge image

All measurements happen in a face-on frame where R25 = scale px (default 400). Images are blurred to a
common isotropic PSF there (sigma = 1 px plus whatever is needed to undo the deprojection stretch), so
resolution and inclination do not bias the texture metrics. Signal = log10 luminance (sRGB decoded, sky
subtracted, softened by 1% of the disc median). Dust proxy d = max(0, -(logL - G(logL, 8 px))) with
bright point sources / HII knots masked; only the dark residual enters the texture metrics.

Metrics (zone "in" = 0.15-0.4 R25, "out" = 0.4-0.9 R25, each needs >= 50% coverage):
 bar_*      (barred) frame rescaled so bar half-length = 200 px, bar along +x. The darkest ridge of the
            bar-high-passed logL (G sigma 0.08 Lb removed) is traced each half of the bar with a Viterbi
            path from 0.1 to 1.0 Lb (|y| <= 0.35 Lb; a half whose ridge sits on the window edge is dropped). offset = mean signed y / Lb at 0.2-0.8 Lb, sign + =
            leading side (ahead in rotation); lead_frac = fraction of cuts on the leading side; curv_rms =
            RMS deviation from the best straight line / Lb; turn = total turning angle (deg) of the smoothed
            ridge; width_cv / depth_cv = coefficient of variation of the lane FWHM / contrast along it;
            depth = median lane contrast (dex); width = median FWHM / Lb.
 armdust    mean d^2 on arm pixels / on inter-arm pixels. Arms = top 40% of the azimuthal residual of the
            starlight envelope (90th percentile of logL in 21 px windows, smoothed 12 px) per 0.05 R25
            annulus, inter-arm = bottom 30%.
 gini       Gini coefficient of the local dust energy G(d^2, 12 px) over the zone (0 = uniform everywhere).
 edge       dust-weighted mean sign of d(smoothed light)/dr in arm-edge pixels (+1 = dust on the arms' inner,
            concave edges, -1 = outer edges, 0 = no preference).
 spur_med / spur_f30   structure tensor (grad sigma 1, window 3 px) of d: energy*coherence-weighted
            distribution of the angle between the dark-feature orientation and the local arm direction
            (structure tensor, window 20 px, of the starlight-envelope residual map): median (deg) and
            fraction > 30 deg. pitch = mean signed arm angle to the azimuth; > 0 = arms wind clockwise
            outward, which (trailing arms) gives rot = +1.
 orient_az  |<w exp(2i(phi_feature - phi_azimuth))>| (1 = every dark stroke at one angle to the azimuth,
            i.e. shear-aligned; 0 = isotropic).
 band_*     energy of the dark residual in DoG octaves sigma 1-2, 2-4, 4-8, 8-16 px; band_slope = slope of
            log10 E vs log10 scale; band_peak = largest octave share (single-scale texture -> high).
 psd_slope / psd_bump   radially averaged power spectrum of -d (windowed zone): power-law slope over
            wavelengths 3-48 px and the largest positive residual above that fit (dex; a stamp texture
            gives a bump at its size).
 ac_side    prior-art: largest normalised autocorrelation of -d at lags 0.03-0.4 R25 (deprojected).
 motif      template repetition: for 150 random 21 px dark-texture patches, best normalised
            cross-correlation anywhere else in the zone (shift > 21 px); median over patches.
 blob_spread  std of log10 area of dark blobs (d > 2 sigma, area >= 3 px): small = one feature size.
"""
import argparse, hashlib, json, math, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

Image.MAX_IMAGE_PIXELS = None
CACHE = os.environ.get("GDM_CACHE", "$LAB/tmp/dust-gas-rules/metrics/cache")
SIG_T = float(os.environ.get("GDM_SIGMA", 1.0))  # common PSF sigma in frame px (env GDM_SIGMA)
ZONES = {"in": (0.15, 0.4), "out": (0.4, 0.9)}


# ----------------------------------------------------------------------------------------- loading
def srgb_to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def load_scaled(path, f, crop=None):
    """Decode image at scale f (<= 1) of original pixels; returns linear luminance and actual scale."""
    im = Image.open(path)
    W, H = im.size
    if crop is None:
        crop = [0, 0, W, H]
    x0, y0, x1, y1 = crop
    want = (max(1, round((x1 - x0) * f)), max(1, round((y1 - y0) * f)))
    im.draft("RGB", (max(1, round(W * f)), max(1, round(H * f))))
    s = im.size[0] / W  # draft scale
    im = im.convert("RGB")
    box = (x0 * s, y0 * s, min(x1 * s, im.size[0]), min(y1 * s, im.size[1]))
    im = im.resize(want, Image.LANCZOS, box=box)
    a = srgb_to_lin(np.asarray(im, np.float64) / 255.0)
    lum = a @ np.array([0.2126, 0.7152, 0.0722])
    return lum, want[0] / (x1 - x0), (x0, y0)


def deproject(g, name, scale, unit_r, target_r, angle_deg=0.0):
    """Face-on frame where length unit_r (original px, along the disc) maps to target_r px.
    angle_deg rotates the output so that disc-frame direction angle_deg lies along +x.
    Returns logL, valid mask, frame size info."""
    key = json.dumps([g.get(k) for k in ("path", "centre", "pa", "incl", "r25", "crop")] +
                     [unit_r, target_r, angle_deg, scale, SIG_T, 3], sort_keys=True)
    h = hashlib.sha1(key.encode()).hexdigest()[:16]
    cp = os.path.join(CACHE, f"{name}-{h}.npz")
    if os.path.exists(cp):
        z = np.load(cp)
        return z["L"], z["valid"], json.loads(str(z["info"]))
    inc = math.radians(g["incl"])
    ci = math.cos(inc)
    # decode so that the projected minor axis has ~1.3 px per frame px
    f = min(1.0, 1.3 * target_r / (unit_r * ci))
    lum, fs, (x0, y0) = load_scaled(g["path"], f, g.get("crop"))
    cx, cy = (g["centre"][0] - x0) * fs, (g["centre"][1] - y0) * fs
    k = unit_r * fs / target_r  # loaded px per frame px along the major axis
    R = int(round(1.1 * scale)) if target_r == scale else int(round(1.6 * target_r))
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float64)
    X, Y = xx, -yy  # displayed up = +Y
    a = math.radians(angle_deg)
    u = X * math.cos(a) - Y * math.sin(a)  # disc-frame coordinates
    v = X * math.sin(a) + Y * math.cos(a)
    pa = math.radians(g["pa"])
    ah = np.array([math.cos(pa), -math.sin(pa)])  # (x, y_down) of major axis
    bh = np.array([-math.sin(pa), -math.cos(pa)])
    px = cx + k * (u * ah[0] + v * ci * bh[0])
    py = cy + k * (u * ah[1] + v * ci * bh[1])
    valid = (px >= 1) & (px <= lum.shape[1] - 2) & (py >= 1) & (py <= lum.shape[0] - 2)
    # sky: 3rd percentile of the decoded frame (renders: black background)
    sky = np.percentile(lum, 3)
    # pre-blur in loaded px so the frame is not aliased when k > 1
    if k > 1:
        lum_b = ndi.gaussian_filter(lum, 0.5 * k)
    else:
        lum_b = lum
    out = ndi.map_coordinates(lum_b, [py, px], order=1, mode="nearest") - sky
    # native PSF in frame px (0.5 loaded px, or the pre-blur), along major (u) and minor (v)
    s_load = max(0.5, 0.5 * k)
    su0, sv0 = s_load / k, s_load / (k * ci)
    st = max(SIG_T, sv0)
    # blur along disc u/v: need anisotropic gaussian along rotated axes -> do it in disc orientation
    eu = math.sqrt(max(st ** 2 - su0 ** 2, 0)); ev = math.sqrt(max(st ** 2 - sv0 ** 2, 0))
    out = aniso_blur(out, eu, ev, angle_deg)
    r = np.hypot(X, Y) / target_r * (unit_r / g["r25"])
    disc = valid & (r > 0.3) & (r < 0.9)
    med = np.median(out[disc]) if disc.sum() > 100 else np.median(out[valid])
    eps = 0.01 * max(med, 1e-6)
    L = np.log10(np.clip(out, 0, None) + eps)
    L[~valid] = np.nan
    info = dict(k=k, sigma_native_minor=sv0, sigma_eff=st, R=R)
    os.makedirs(CACHE, exist_ok=True)
    np.savez_compressed(cp, L=L.astype(np.float32), valid=valid, info=json.dumps(info))
    return L.astype(np.float32), valid, info


def aniso_blur(img, su, sv, angle_deg):
    """Gaussian blur with sigma su along disc-u and sv along disc-v, where disc-u is at -angle_deg in
    the frame (frame was rotated by angle_deg)."""
    if su < 0.05 and sv < 0.05:
        return img
    if abs(angle_deg) < 1e-6:
        return ndi.gaussian_filter(img, (max(sv, 1e-3), max(su, 1e-3)))
    rot = ndi.rotate(img, -angle_deg, reshape=False, order=1, mode="nearest")
    rot = ndi.gaussian_filter(rot, (max(sv, 1e-3), max(su, 1e-3)))
    return ndi.rotate(rot, angle_deg, reshape=False, order=1, mode="nearest")


# ----------------------------------------------------------------------------------------- helpers
def nan_gauss(a, s, valid):
    w = ndi.gaussian_filter(valid.astype(np.float64), s)
    v = ndi.gaussian_filter(np.where(valid, a, 0.0), s)
    return v / np.maximum(w, 1e-6)


def robust_std(x):
    x = x[np.isfinite(x)]
    return 1.4826 * np.median(np.abs(x - np.median(x))) if x.size else np.nan


def struct_tensor(img, sg, si):
    gx = ndi.gaussian_filter(img, sg, order=(0, 1))
    gy = -ndi.gaussian_filter(img, sg, order=(1, 0))  # y up
    Jxx = ndi.gaussian_filter(gx * gx, si); Jyy = ndi.gaussian_filter(gy * gy, si)
    Jxy = ndi.gaussian_filter(gx * gy, si)
    tr = Jxx + Jyy + 1e-20
    coh = np.sqrt((Jxx - Jyy) ** 2 + 4 * Jxy ** 2) / tr
    phi_g = 0.5 * np.arctan2(2 * Jxy, Jxx - Jyy)
    return phi_g + np.pi / 2, coh, tr  # feature orientation (perpendicular to gradient)


def wmedian(x, w):
    o = np.argsort(x); c = np.cumsum(w[o]); return float(x[o][np.searchsorted(c, 0.5 * c[-1])])


def gini(x):
    x = np.sort(x[np.isfinite(x)]); n = x.size
    if n == 0 or x.sum() <= 0:
        return np.nan
    return float((2 * np.arange(1, n + 1) - n - 1) @ x / (n * x.sum()))


def fit_spiral(res, X, Y, mask):
    """Global log-spiral fit; returns (m, pitch_deg, amplitude). pitch > 0: arms wind clockwise outward."""
    r = np.hypot(X, Y)[mask]; th = np.arctan2(Y, X)[mask]; v = res[mask]
    w = v / r ** 2; lr = np.log(r); norm = np.sum(np.abs(w))
    best = (2, 20.0, 0.0)
    for m in (2, 3, 4):
        e_m = np.exp(-1j * m * th) * w
        for p in np.r_[-50:-7:1.0, 8:51:1.0]:
            amp = abs(np.sum(e_m * np.exp(-1j * (m / math.tan(math.radians(p))) * lr))) / norm
            if amp > best[2]:
                best = (m, float(p), float(amp))
    return best


# ----------------------------------------------------------------------------------------- metrics
def disc_metrics(name, g, scale, rng):
    L, valid, info = deproject(g, name, scale, g["r25"], scale)
    R = info["R"]
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float64)
    X, Y = xx, -yy
    rr = np.hypot(X, Y) / scale
    Lz = np.where(valid, L, np.nanmedian(L[valid]))
    sm8 = nan_gauss(Lz, 8, valid)
    b = Lz - sm8
    sd = robust_std(b[valid & (rr < 0.95)])
    bright = ndi.binary_dilation((b > 3 * sd) & valid, iterations=3)
    good = valid & ~bright & ~ndi.binary_dilation(~valid, iterations=10)
    d = np.where(good, np.clip(-b, 0, None), 0.0)
    out = dict(sigma_native=round(info["sigma_native_minor"], 2))

    # light map for arms + spiral fit
    # starlight envelope: 90th percentile in 21 px windows, so dust does not carve the arm mask
    A = nan_gauss(ndi.percentile_filter(Lz, 90, size=21), 12, valid)
    res = np.full_like(A, np.nan)
    edges = np.arange(0.1, 0.95, 0.05)
    armm = np.zeros_like(valid); intm = np.zeros_like(valid)
    for r0, r1 in zip(edges[:-1], edges[1:]):
        sel = good & (rr >= r0) & (rr < r1)
        if sel.sum() < 50:
            continue
        res[sel] = A[sel] - np.median(A[sel])
        q60, q30 = np.percentile(res[sel], [60, 30])
        armm |= sel & (res >= q60); intm |= sel & (res <= q30)
    rmax_cov = max([r1 for r0, r1 in zip(edges[:-1], edges[1:])
                    if (valid & (rr >= r0) & (rr < r1)).sum() > 0.5 * ((rr >= r0) & (rr < r1)).sum()] or [0])
    rbar = bar_geom(g)[1] / g["r25"] if has_bar(g) else 0.0
    th = np.arctan2(Y, X)
    phi_az = th + np.pi / 2
    # arm residual (azimuthal median profile removed) -> local arm direction and its radial derivative
    rb = np.clip((rr / 0.02).astype(int), 0, 60)
    prof = np.array([np.median(A[good & (rb == i)]) if (good & (rb == i)).sum() > 20 else np.nan for i in range(61)])
    prof = np.interp(np.arange(61), np.where(np.isfinite(prof))[0], prof[np.isfinite(prof)])
    resf = ndi.gaussian_filter(A - prof[rb], 2)
    dA_dr = (np.gradient(resf, axis=1) * X - np.gradient(resf, axis=0) * Y) / np.maximum(np.hypot(X, Y), 1)
    phi_arm, coh_a, tr_a = struct_tensor(resf, 3.0, 20.0)
    fmask = good & (rr > max(0.2, 1.15 * rbar)) & (rr < min(0.9, rmax_cov))
    wa = (tr_a * coh_a)[fmask]
    zp = (wa * np.exp(2j * (phi_arm - phi_az)[fmask])).sum() / max(wa.sum(), 1e-30)
    pitch = math.degrees(np.angle(zp) / 2)  # > 0: arms wind clockwise outward -> trailing => rot +1
    rot = g.get("rot") or (1 if pitch > 0 else -1)
    out.update(pitch=round(pitch, 1), pitch_coherence=round(float(abs(zp)), 3), rot=rot,
               rot_source="geometry" if g.get("rot") else "winding")

    # orientation fields
    phi_f, coh, tr = struct_tensor(ndi.gaussian_filter(d, 0.7), 1.0, 3.0)
    wst = tr * coh
    # dark texture for repetition metrics
    t = -d

    for zn, (z0, z1) in ZONES.items():
        zm = (rr >= z0) & (rr < z1)
        cov = (good & zm).sum() / zm.sum()
        if cov < 0.5:
            out[zn] = None
            continue
        zg = good & zm
        o = dict(cov=round(float(cov), 2))
        e = d ** 2
        if (armm & zg).sum() > 200 and (intm & zg).sum() > 200:
            o["armdust"] = e[armm & zg].mean() / max(e[intm & zg].mean(), 1e-12)
        loc = nan_gauss(e, 12, good)
        o["gini"] = gini(loc[zg][::7])
        gsel = zg & (np.abs(dA_dr) > np.percentile(np.abs(dA_dr[zg]), 50))
        o["edge"] = float((e[gsel] * np.sign(dA_dr[gsel])).sum() / max(e[gsel].sum(), 1e-12))
        w = wst[zg]
        da = np.abs(np.angle(np.exp(2j * (phi_f[zg] - phi_arm[zg])))) / 2  # 0..pi/2
        if np.isfinite(pitch):
            o["spur_med"] = math.degrees(wmedian(da, w))
            o["spur_f30"] = float(w[da > math.radians(30)].sum() / w.sum())
        o["orient_az"] = float(abs((w * np.exp(2j * (phi_f[zg] - phi_az[zg]))).sum()) / w.sum())
        # band energies (dark residual of DoG octaves)
        E = []
        for s in (SIG_T, 2 * SIG_T, 4 * SIG_T, 8 * SIG_T):
            db = np.clip(-(nan_gauss(Lz, s, valid) - nan_gauss(Lz, 2 * s, valid)), 0, None)
            E.append(float((db[zg] ** 2).mean()))
        E = np.array(E)
        o["band_slope"] = float(np.polyfit(np.log10(np.array([1.5, 3, 6, 12]) * SIG_T), np.log10(E + 1e-20), 1)[0])
        o["band_peak"] = float(E.max() / E.sum())
        # windowed PSD of the dark texture inside the zone (bounding box)
        ys, xs = np.where(zg)
        sub = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
        win = ndi.gaussian_filter(zg[sub].astype(float), 4)
        tz = np.where(zg[sub], t[sub] - t[zg].mean(), 0) * win
        P = np.abs(np.fft.fftshift(np.fft.fft2(tz))) ** 2
        ky, kx = np.indices(P.shape); kr = np.hypot((ky - P.shape[0] // 2) / P.shape[0], (kx - P.shape[1] // 2) / P.shape[1])
        kb = np.logspace(np.log10(1 / 48), np.log10(1 / (3 * SIG_T)), 16)
        idx = np.digitize(kr.ravel(), kb)
        pk = np.array([P.ravel()[idx == i].mean() for i in range(1, len(kb))])
        kc = np.sqrt(kb[1:] * kb[:-1])
        lk, lp = np.log10(kc), np.log10(pk + 1e-30)
        cf = np.polyfit(lk, lp, 1)
        o["psd_slope"] = float(cf[0]); o["psd_bump"] = float((lp - np.polyval(cf, lk)).max())
        # autocorrelation side peak (prior art, deprojected)
        x = np.where(zg[sub], t[sub] - t[zg].mean(), 0)
        msk = zg[sub].astype(float)
        sh = (2 * x.shape[0], 2 * x.shape[1])
        F = np.fft.rfft2(x, s=sh); M = np.fft.rfft2(msk, s=sh)
        ac = np.fft.fftshift(np.fft.irfft2(F * np.conj(F), s=sh)); cn = np.fft.fftshift(np.fft.irfft2(M * np.conj(M), s=sh))
        c0 = ac[sh[0] // 2, sh[1] // 2] / cn[sh[0] // 2, sh[1] // 2]
        acn = np.where(cn > 0.25 * msk.sum(), ac / np.maximum(cn, 1) / c0, 0)
        ly, lx = np.indices(sh); lr = np.hypot(ly - sh[0] // 2, lx - sh[1] // 2) / scale
        o["ac_side"] = float(acn[(lr >= 0.03) & (lr <= 0.4)].max())
        o["motif"] = motif_score(np.where(zg, t, np.nan), zg, rng)
        # blob size spread
        thr = 2 * robust_std(b[zg])
        lab, n = ndi.label((d > thr) & zg)
        if n > 20:
            areas = ndi.sum(np.ones_like(d), lab, np.arange(1, n + 1))
            areas = areas[areas >= 3]
            o["blob_spread"] = float(np.std(np.log10(areas))) if areas.size > 20 else None
        out[zn] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in o.items()}
    return out


def motif_score(t, zg, rng, P=21, N=150):
    """Median over random patches of the best normalised cross-correlation elsewhere (shift > P)."""
    img = np.nan_to_num(t)
    m = zg.astype(float)
    h = P // 2
    inner = ndi.binary_erosion(zg, iterations=h + 1)
    ys, xs = np.where(inner)
    if ys.size < N:
        return None
    pick = rng.choice(ys.size, N, replace=False)
    sh = (img.shape[0] + P, img.shape[1] + P)
    Fi = np.fft.rfft2(img, s=sh); Fi2 = np.fft.rfft2(img ** 2, s=sh); Fm = np.fft.rfft2(m, s=sh)
    box = np.zeros((P, P)); box[:] = 1
    Fb = np.conj(np.fft.rfft2(box, s=sh))
    s1 = np.fft.irfft2(Fi * Fb, s=sh)[:img.shape[0], :img.shape[1]]
    s2 = np.fft.irfft2(Fi2 * Fb, s=sh)[:img.shape[0], :img.shape[1]]
    cnt = np.fft.irfft2(Fm * Fb, s=sh)[:img.shape[0], :img.shape[1]]
    full = cnt > P * P - 0.5
    var = np.maximum(s2 - s1 ** 2 / (P * P), 1e-20)
    best = []
    for i in pick:
        y, x = ys[i], xs[i]
        tp = img[y - h:y + h + 1, x - h:x + h + 1]
        tp = tp - tp.mean(); nt = np.sqrt((tp ** 2).sum())
        if nt < 1e-9:
            continue
        num = np.fft.irfft2(Fi * np.conj(np.fft.rfft2(tp, s=sh)), s=sh)[:img.shape[0], :img.shape[1]]
        ncc = num / (np.sqrt(var) * nt)
        yy, xx = np.ogrid[:img.shape[0], :img.shape[1]]
        far = (np.abs(yy - (y - h)) > P) | (np.abs(xx - (x - h)) > P)
        c = np.where(full & far, ncc, -1)
        best.append(c.max())
    return float(np.median(best)) if best else None


def has_bar(g):
    return g.get("bar_pa") is not None or g.get("bar_psi") is not None


def bar_geom(g):
    """(bar angle in the deprojected frame, radians CCW from the line of nodes; deprojected half-length in
    original px). Either from the projected bar_pa / bar_len, or given directly as bar_psi (deg) and
    bar_len_r25 (fraction of r25) measured on the --preview image."""
    if g.get("bar_psi") is not None:
        return math.radians(g["bar_psi"]), g["bar_len_r25"] * g["r25"]
    inc = math.radians(g["incl"]); beta = math.radians(g["bar_pa"] - g["pa"])
    psi = math.atan2(math.sin(beta) / math.cos(inc), math.cos(beta))
    return psi, g["bar_len"] * math.hypot(math.cos(beta), math.sin(beta) / math.cos(inc))


def bar_metrics(name, g, scale, rot):
    """Lane metrics in a frame with bar half-length 200 px, bar along +x."""
    Lb = 200
    psi, lb_disc = bar_geom(g)
    L, valid, info = deproject(g, name, scale, lb_disc, Lb, angle_deg=math.degrees(psi))
    R = info["R"]
    Lz = np.where(valid, L, np.nanmedian(L[valid]))
    hp = ndi.gaussian_filter(Lz - nan_gauss(Lz, 0.08 * Lb, valid), 1.5)
    hp[~valid] = np.nan
    ny = int(0.35 * Lb)
    ys = np.arange(-ny, ny + 1)
    res = dict(bar_len_disc_px=round(lb_disc, 1), bar_psi=round(math.degrees(psi), 1))
    halves = {}
    for h in (1, -1):
        ts = np.arange(0.1, 1.0001, 0.01)
        prof = []
        for tt in ts:
            col = R + int(round(h * tt * Lb))
            prof.append(hp[R - ys, col])  # row = R - y
        Pm = np.array(prof)
        if np.isnan(Pm).mean() > 0.2:
            halves[h] = None
            continue
        Pm = np.nan_to_num(Pm, nan=np.nanmax(Pm))
        Pm = (Pm - np.median(Pm)) / (robust_std(Pm) + 1e-9)
        # Viterbi: min sum P + lam * dy^2, dy per step of 2 px in x
        lam = float(os.environ.get("GDM_LAMBDA", 0.05))  # ridge stiffness per (px)^2
        n, m = Pm.shape
        cost = Pm[0].copy(); back = np.zeros((n, m), int)
        dyy = (ys[None, :] - ys[:, None]) ** 2
        for i in range(1, n):
            tot = cost[None, :] + lam * dyy  # [to, from]
            back[i] = np.argmin(tot, 1); cost = tot[np.arange(m), back[i]] + Pm[i]
        path = np.zeros(n, int); path[-1] = int(np.argmin(cost))
        for i in range(n - 1, 0, -1):
            path[i - 1] = back[i, path[i]]
        y0 = ys[path].astype(float)
        if (np.abs(y0) >= 0.33 * Lb).mean() > 0.25:  # ridge stuck on the search-window edge: no lane
            halves[h] = None
            continue
        # per-cut width and depth (in dex on unnormalised hp)
        W, D = [], []
        for i, tt in enumerate(ts):
            p = hp[R - ys, R + int(round(h * tt * Lb))]
            j = path[i]
            lo, hi = max(0, j - int(0.15 * Lb)), min(m, j + int(0.15 * Lb) + 1)
            base = 0.5 * (np.nanmax(p[lo:j + 1]) + np.nanmax(p[j:hi]))
            dep = base - p[j]
            if not np.isfinite(dep) or dep <= 0:
                W.append(np.nan); D.append(np.nan); continue
            half = p[j] + 0.5 * dep
            a = j
            while a > lo and p[a] < half: a -= 1
            c = j
            while c < hi - 1 and p[c] < half: c += 1
            W.append((c - a) / Lb); D.append(dep)
        W, D = np.array(W), np.array(D)
        sel = (ts >= 0.2) & (ts <= 0.8)
        lead = y0 * h * rot / Lb
        xs_ = ts * Lb
        cf = np.polyfit(xs_, y0, 1)
        curv = np.sqrt(np.mean((y0 - np.polyval(cf, xs_)) ** 2)) / Lb
        ysm = ndi.gaussian_filter1d(y0.astype(float), 10, mode="nearest")
        ang = np.unwrap(np.arctan2(np.gradient(ysm), np.gradient(xs_)))
        halves[h] = dict(offset=float(lead[sel].mean()), lead_frac=float((lead[sel] > 0).mean()),
                         curv_rms=float(curv), turn=float(np.degrees(np.abs(np.diff(ang)).sum())),
                         width=float(np.nanmedian(W)), width_cv=float(np.nanstd(W) / np.nanmean(W)),
                         depth=float(np.nanmedian(D)), depth_cv=float(np.nanstd(D) / np.nanmean(D)),
                         path=[round(float(v) / Lb, 3) for v in y0[::10]])
    hv = [v for v in halves.values() if v]
    if not hv:
        return res
    for k in ("offset", "lead_frac", "curv_rms", "turn", "width", "width_cv", "depth", "depth_cv"):
        res["bar_" + k] = round(float(np.mean([v[k] for v in hv])), 3)
    res["bar_halves"] = {("+x" if h > 0 else "-x"): v for h, v in halves.items()}
    return res


# ----------------------------------------------------------------------------------------- driver
# (metric, zoned?, direction expected for the criticised render look: "lo"/"hi" vs the real range, None = no prior)
SUMMARY = [("bar_offset", 0, "lo"), ("bar_lead_frac", 0, "lo"), ("bar_curv_rms", 0, "lo"), ("bar_turn", 0, "lo"),
           ("bar_width_cv", 0, "lo"), ("bar_depth_cv", 0, "lo"), ("bar_depth", 0, None), ("bar_width", 0, None),
           ("armdust", 1, "lo"), ("gini", 1, "lo"), ("edge", 1, None), ("spur_med", 1, "lo"), ("spur_f30", 1, "lo"),
           ("orient_az", 1, "hi"), ("band_slope", 1, None), ("band_peak", 1, "hi"), ("psd_slope", 1, None),
           ("psd_bump", 1, "hi"), ("ac_side", 1, "hi"), ("motif", 1, "hi"), ("blob_spread", 1, "lo")]


def run_one(name, g, scale):
    rng = np.random.default_rng(1)
    out = dict(name=name, role=g.get("role", "ref"))
    out.update(disc_metrics(name, g, scale, rng))
    if has_bar(g):
        out.update(bar_metrics(name, g, scale, out["rot"]))
    return out


def summary(rows):
    cols = []
    for key, z, dirn in SUMMARY:
        for zn in (ZONES if z else [None]):
            cols.append((key, zn, dirn))
    def get(r, key, zn):
        v = (r.get(zn) or {}).get(key) if zn else r.get(key)
        return v if isinstance(v, (int, float)) and v is not None and np.isfinite(v) else None
    refs = [r for r in rows if r["role"] == "ref" and r.get("range", True)]
    rend = [r for r in rows if r["role"] != "ref"]
    names = [r["name"] for r in rows]
    w = max(len(n) for n in names)
    print("\n%-18s %3s %15s  " % ("metric", "exp", "real range") + "  ".join(n[:12].rjust(12) for n in names))
    for key, zn, dirn in cols:
        vals = [get(r, key, zn) for r in refs if not (key.startswith("bar_") and r.get("bar_range") is False)]
        vv = [v for v in vals if v is not None]
        if not vv:
            continue
        lo, hi = min(vv), max(vv)
        cells = []
        for r in rows:
            v = get(r, key, zn)
            s = "-" if v is None else f"{v:.3g}"
            if v is not None and r["role"] != "ref" and (v < lo or v > hi):
                side = "lo" if v < lo else "hi"
                s += "?" if dirn is None else ("*" if side == dirn else "!")
            cells.append(s.rjust(12))
        lab = key + (f"[{zn}]" if zn else "")
        print("%-18s %3s %7.3g..%-6.3g  " % (lab, dirn or "", lo, hi) + "  ".join(cells))
    print("(render outside the real range: * on the side the criticism predicts, ! on the opposite side, "
          "? no predicted side; range over %d refs)" % len(refs))


def fit_helper(name, g):
    """Print isophote-moment ellipses (centre, axis ratio, angle CCW from +x as displayed)."""
    im = Image.open(g["path"]); W, H = im.size
    f = 800 / max(W, H)
    lum, fs, (x0, y0) = load_scaled(g["path"], f, g.get("crop"))
    s = ndi.gaussian_filter(lum, 3) - np.percentile(lum, 3)
    cy, cx = np.unravel_index(np.argmax(ndi.gaussian_filter(lum, 2)), lum.shape)
    print(f"{name}: peak at ({cx / fs + x0:.0f}, {cy / fs + y0:.0f}) orig px")
    for q in (0.5, 0.3, 0.15, 0.08, 0.04):
        lev = q * s[cy, cx]
        lab, _ = ndi.label(s > lev)
        msk = lab == lab[cy, cx]
        yy, xx = np.nonzero(msk)
        mx, my = xx.mean(), yy.mean(); dx, dy = xx - mx, -(yy - my)
        cxx, cyy, cxy = (dx * dx).mean(), (dy * dy).mean(), (dx * dy).mean()
        ev = np.linalg.eigvalsh([[cxx, cxy], [cxy, cyy]])
        ang = 0.5 * math.degrees(math.atan2(2 * cxy, cxx - cyy))
        print(f"  level {q:4.2f}: centre ({mx / fs + x0:.0f},{my / fs + y0:.0f}) a={2 * math.sqrt(ev[1]) / fs:.0f}px "
              f"b/a={math.sqrt(ev[0] / ev[1]):.2f} (incl {math.degrees(math.acos(min(1, math.sqrt(ev[0] / ev[1])))):.0f}) "
              f"angle={ang:.0f} touches_edge={bool(msk[0].any() or msk[-1].any() or msk[:, 0].any() or msk[:, -1].any())}")


def preview(name, g, scale, outdir):
    L, valid, info = deproject(g, name, scale, g["r25"], scale)
    lo, hi = np.nanpercentile(L, [5, 99.7])
    a = np.clip((np.nan_to_num(L, nan=lo) - lo) / (hi - lo), 0, 1)
    img = Image.fromarray((a * 255).astype(np.uint8)).convert("RGB")
    from PIL import ImageDraw
    dr = ImageDraw.Draw(img); R = info["R"]
    for rr in (0.4, 0.9, 1.0):
        dr.ellipse([R - rr * scale, R - rr * scale, R + rr * scale, R + rr * scale], outline=(255, 0, 0))
    if has_bar(g):
        psi, lb = bar_geom(g); lb = lb / g["r25"] * scale
        dr.line([R - lb * math.cos(psi), R + lb * math.sin(psi), R + lb * math.cos(psi), R - lb * math.sin(psi)], fill=(0, 255, 0))
    p = os.path.join(outdir, f"deproj-{name}.png"); img.resize((600, 600)).save(p); print(p)
    if has_bar(g):
        L2, v2, i2 = deproject(g, name, scale, lb / scale * g["r25"], 200, angle_deg=math.degrees(psi))
        R2 = i2["R"]
        c = L2[R2 - 120:R2 + 121, R2 - 230:R2 + 231]
        lo, hi = np.nanpercentile(c, [2, 99.5])
        a = np.clip((np.nan_to_num(c, nan=lo) - lo) / (hi - lo), 0, 1)
        p = os.path.join(outdir, f"bar-{name}.png"); Image.fromarray((a * 255).astype(np.uint8)).save(p); print(p)


def selftest():
    """Synthetic checks of the angle / winding / lane-side conventions."""
    rng = np.random.default_rng(0)
    N = 801; R = 400
    yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(float); X, Y = xx, -yy
    r = np.hypot(X, Y); th = np.arctan2(Y, X)
    # 1) two-arm log spiral with pitch +20 deg (arms wind clockwise outward) -> fit pitch ~ +20
    p = 20.0
    arms = np.cos(2 * th + (2 / math.tan(math.radians(p))) * np.log(np.maximum(r, 1) / 100))
    m = (r > 80) & (r < 360)
    print("spiral fit (expect m=2, pitch=+20):", fit_spiral(arms, X, Y, m))
    pa_, ca_, ta_ = struct_tensor(arms, 3.0, 20.0); wa = (ta_ * ca_)[m]
    zp = (wa * np.exp(2j * (pa_ - th - np.pi / 2)[m])).sum() / wa.sum()
    print("local pitch from light structure tensor (expect +20): %.1f" % math.degrees(np.angle(zp) / 2))
    thin = np.cos(8 * th + (8 / math.tan(math.radians(p))) * np.log(np.maximum(r, 1) / 100))
    phi_f, coh, tr = struct_tensor(thin, 1.0, 3.0)
    phi_arm = th + math.atan2(-1.0 / math.tan(math.radians(p)), 1.0)
    da = np.abs(np.angle(np.exp(2j * (phi_f - phi_arm)))) / 2
    print("feature vs arm direction on spiral strokes (expect ~0 deg): %.1f" % math.degrees(np.median(da[m])))
    # 2) orientation: strokes along the azimuth -> orient_az ~ 1 and feature angle == azimuth
    strokes = np.cos(r / 3.0)  # rings: features along azimuth
    phi_f, coh, tr = struct_tensor(strokes, 1.0, 3.0)
    w = (tr * coh)[m]
    print("ring orientation R (expect ~1):", abs((w * np.exp(2j * (phi_f[m] - th[m] - np.pi / 2))).sum()) / w.sum())
    noise = rng.normal(size=(N, N))
    phi_f, coh, tr = struct_tensor(noise, 1.0, 3.0); w = (tr * coh)[m]
    print("white noise R (expect ~0):", abs((w * np.exp(2j * (phi_f[m] - th[m] - np.pi / 2))).sum()) / w.sum())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--geometry"); ap.add_argument("names", nargs="*")
    ap.add_argument("--fit"); ap.add_argument("--preview")
    ap.add_argument("--outdir", default="$LAB/tmp/dust-gas-rules/metrics/view")
    ap.add_argument("--selftest", action="store_true")
    ap.add_argument("--table", help="re-print the summary from a saved JSON-lines output (range flags from --geometry)")
    ap.add_argument("--jobs", type=int, default=1, help="images measured in parallel")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    G = json.load(open(a.geometry))
    base = os.path.dirname(os.path.abspath(a.geometry))
    imgs = G["images"]
    for g in imgs.values():
        if not os.path.isabs(g["path"]):
            g["path"] = os.path.join(base, g["path"])
    scale = G.get("scale", 400)
    if a.fit:
        return fit_helper(a.fit, imgs[a.fit])
    if a.preview:
        return preview(a.preview, imgs[a.preview], scale, a.outdir)
    if a.table:
        rows = [json.loads(l) for l in open(a.table) if l.startswith("{")]
        for r in rows:
            r["range"] = imgs.get(r["name"], {}).get("range", True)
            if "bar_range" in imgs.get(r["name"], {}):
                r["bar_range"] = imgs[r["name"]]["bar_range"]
        return summary([r for r in rows if not a.names or r["name"] in a.names])
    names = a.names or list(imgs)
    rows = []
    if a.jobs > 1:
        from multiprocessing import Pool
        with Pool(a.jobs) as pool:
            res = pool.starmap(run_one, [(n, imgs[n], scale) for n in names])
    else:
        res = (run_one(n, imgs[n], scale) for n in names)
    for n, r in zip(names, res):
        r["range"] = imgs[n].get("range", True)
        if "bar_range" in imgs[n]:
            r["bar_range"] = imgs[n]["bar_range"]
        print(json.dumps(r), flush=True)
        rows.append(r)
    summary(rows)


if __name__ == "__main__":
    main()
