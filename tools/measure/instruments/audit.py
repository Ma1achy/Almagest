"""Instrument audit: compare rendered blank fields with real survey products.

Usage: python3 -I tools/measure/instruments/audit.py REFERENCES RENDER_DIR OUT_JSON [SHEET_DIR]

REFERENCES is the read-only galaxy-splat-references library. RENDER_DIR holds
capture.mjs output. Every statistic is computed by the same code on the real
product and on the calibrated render tap, in signed nMgy per product pixel.
"""

import json
import re
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import (binary_dilation, gaussian_filter, label, map_coordinates,
                           maximum_filter, median_filter)

# Held-out galaxies (evaluation only) and the two within 1 deg of them (M81, NGC 5474).
HOLDOUT = re.compile(r"(holdout|ngc0?628|m74|ngc1300|ngc0?891|m101|ngc5457|m82|ngc3034|mice|ngc4676|ngc3351|m95|"
                     r"ngc4321|m100|ngc2403|sombrero|m104|ngc4594|ngc5907|m63|ngc5055|m94|ngc4736|m83|ngc5236|"
                     r"m81|ngc3031|ngc5474)", re.I)
AB_VEGA = {"Y": .600, "J": .916, "H": 1.366, "Ks": 1.827, "W1": 2.699, "W2": 3.339, "W3": 5.174, "W4": 6.620,
           "2J": .91, "2H": 1.39, "2Ks": 1.85}
# Registered AB zero points for 1 e-/s (HST) where a field lacks PHOTFLAM.
HST_ZP = {"F435W": 25.652, "F606W": 26.489, "F775W": 25.658, "F814W": 25.937, "F110W": 26.822, "F160W": 25.941,
          "F438W": 24.839, "F555W": 25.813}
GALEX_ZP = {"FUV": 18.82, "NUV": 20.08}

# job id -> list of (reference file, band index in file, render channel, label)
F, R = "segmented/fields/", "data/"
REFERENCES = {
    "hst_acs": [(F + "candels_F814W", 0, 0, "F814W"), (F + "frontier_F814W", 0, 0, "F814W"),
                (F + "frontier_F606W", 0, 1, "F606W")],
    "hst_wfc3_uvis": [(R + "cena_hst", 2, 0, "F814W"), (R + "cena_hst", 1, 1, "F555W"), (R + "cena_hst", 0, 2, "F438W")],
    "hst_wfc3_ir": [(R + "ngc2841_hst_ir", 1, 0, "F160W")],
    "jwst_nircam": [(F + "ceers_f200w", 0, 0, "F200W"), (F + "ceers_f150w", 0, 1, "F150W"),
                    (F + "jades_f200w", 0, 0, "F200W"), (F + "jades_f150w", 0, 1, "F150W")],
    "jwst_nircam_lw": [(F + "primer_F444W", 0, 0, "F444W"), (F + "cosmos_web_F444W", 0, 0, "F444W"),
                       (F + "cosmos_web_F277W", 0, 2, "F277W")],
    "jwst_miri": [(R + "izw18_jwst_miri", 0, 2, "F770W"), (R + "izw18_jwst_miri", 2, 1, "F1130W")],
    "euclid": [(F + "hudf_euclid_vis_VIS", 0, 2, "VIS"), (F + "edf_s_H", 0, 0, "H"), (F + "edf_s_Y", 0, 1, "Y")],
    "legacy": [(F + "a2744_z", 0, 0, "z"), (F + "a2744_r", 0, 1, "r"), (F + "a2744_g", 0, 2, "g")],
    "des": [(F + "tile_cartwheel_des_i", 0, 0, "i"), (F + "tile_cartwheel_des_r", 0, 1, "r"),
            (F + "tile_cartwheel_des_g", 0, 2, "g")],
    "ps1": [(F + "tile_antennae_ps1_i", 0, 0, "i"), (F + "tile_antennae_ps1_r", 0, 1, "r"),
            (F + "tile_antennae_ps1_g", 0, 2, "g")],
    "sdss": [(F + "tile_arp87_sdss_i", 0, 0, "i"), (F + "tile_arp87_sdss_r", 0, 1, "r"),
             (F + "tile_arp87_sdss_g", 0, 2, "g")],
    "hsc": [(F + "uds_hsc_r", 0, 1, "r"), (F + "uds_hsc_g", 0, 2, "g")],
    "kids": [(R + "hudf_kids", 3, 0, "i"), (R + "hudf_kids", 2, 1, "r"), (R + "hudf_kids", 1, 2, "g")],
    "vista": [(R + "hudf_vista", 3, 0, "Ks"), (R + "hudf_vista", 1, 1, "J"), (R + "hudf_vista", 0, 2, "Y")],
    "twomass": [(R + "hudf_2mass", 2, 0, "2Ks"), (R + "hudf_2mass", 1, 1, "2H"), (R + "hudf_2mass", 0, 2, "2J")],
    "irac": [(F + "tile_m51_dustpedia_irac_IRAC4p5", 0, 1, "I2"), (F + "tile_m51_dustpedia_irac_IRAC3p6", 0, 2, "I1")],
    "wise": [(F + "tile_antennae_allwise_W3", 0, 0, "W3"), (F + "tile_antennae_allwise_W2", 0, 1, "W2"),
             (F + "tile_antennae_allwise_W1", 0, 2, "W1")],
    "galex": [(R + "hudf_galex", 1, 0, "NUV"), (R + "hudf_galex", 0, 2, "FUV")],
}


def meta_for(root, path):
    p = Path(path)
    side = root / (str(p) + ".json")
    if side.exists():
        return json.loads(side.read_text())
    rec = root / "records" / (p.name + ".json")
    return json.loads(rec.read_text())


def to_nmgy(meta, band, label_):
    """Multiplicative factor from product units to nMgy per product pixel."""
    unit = str(meta.get("flux_unit", ""))
    scale = meta["pixel_scale_arcsec"]
    if unit.startswith("ELECTRONS/S"):
        hdr = meta.get("meta", {}).get("header", {})
        if "PHOTFLAM" in hdr and len(meta.get("bands", [])) == 1:
            zp = -2.5 * np.log10(hdr["PHOTFLAM"]) - 21.10 - 5 * np.log10(hdr["PHOTPLAM"]) + 18.692
        else:
            zp = HST_ZP[label_]
        return 10 ** (-0.4 * (zp - 22.5))
    if unit.startswith("MJy/sr"):
        return 1e6 * (scale / 206264.806) ** 2 / 3.631e-6
    if "nanomaggies" in unit:
        return 1.0
    if meta.get("zp") is not None:
        return 10 ** (-0.4 * (meta["zp"] - 22.5))
    if unit.startswith("Jy/pix"):
        return 1 / 3.631e-6
    if unit.startswith("counts/s"):
        return 10 ** (-0.4 * (GALEX_ZP[label_] - 22.5))
    if unit.startswith("DN per pixel"):
        zps = re.findall(r"MAGZP ([\d./None]+)", unit)[0].split("/")
        names = ["W1", "W2", "W3", "W4"] if "W1" in unit else ["2J", "2H", "2Ks"]
        zp = zps[names.index(label_)]
        if zp == "None":
            return None
        return 10 ** (-0.4 * (float(zp) + AB_VEGA[label_] - 22.5))
    if "ADU" in unit:
        zp = float(re.findall(label_ + r": ADU[^=]*=([\d.]+)", unit)[0])
        return 10 ** (-0.4 * (zp + AB_VEGA[label_] - 22.5))
    return None


def mad(x):
    x = x[np.isfinite(x)]
    return 1.4826 * np.median(np.abs(x - np.median(x))) if x.size else np.nan


def blank_mask(img):
    good = np.isfinite(img) & (img != 0)
    sm = gaussian_filter(np.where(good, img, 0), 2)
    s = mad(sm[good][::7])
    src = sm > np.median(sm[good]) + 2.5 * s
    src = binary_dilation(src, iterations=6)
    return good & ~src


def background(img, box=64):
    """Coarse median background, as survey pipelines subtract before coadd."""
    good = np.isfinite(img)
    a = np.where(good, img, np.nan)
    h, w = a.shape
    ny, nx = max(1, h // box), max(1, w // box)
    grid = np.array([[np.nanmedian(a[i * h // ny:(i + 1) * h // ny, j * w // nx:(j + 1) * w // nx])
                      for j in range(nx)] for i in range(ny)])
    grid = np.where(np.isfinite(grid), grid, np.nanmedian(grid))
    yy = (np.arange(h) + .5) / h * ny - .5
    xx = (np.arange(w) + .5) / w * nx - .5
    return map_coordinates(grid, np.meshgrid(yy, xx, indexing="ij"), order=1, mode="nearest")


def correlation(img, blank):
    out = []
    for dy, dx in ((0, 1), (1, 0), (1, 1)):
        a, b = img[:img.shape[0] - dy, :img.shape[1] - dx], img[dy:, dx:]
        m = blank[:img.shape[0] - dy, :img.shape[1] - dx] & blank[dy:, dx:]
        x, y = a[m] - a[m].mean(), b[m] - b[m].mean()
        out.append(float((x * y).mean() / np.sqrt((x * x).mean() * (y * y).mean())) if m.sum() > 100 else np.nan)
    return out


def spectrum(img, blank, n=32):
    win = np.outer(np.hanning(n), np.hanning(n))
    r = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n))
    h, w = (s // n * n for s in img.shape)
    t = img[:h, :w].reshape(h // n, n, w // n, n).transpose(0, 2, 1, 3).reshape(-1, n, n)
    ok = blank[:h, :w].reshape(h // n, n, w // n, n).transpose(0, 2, 1, 3).reshape(-1, n, n).all((1, 2))
    if ok.sum() < 3:
        return None
    t = t[ok] - t[ok].mean((1, 2), keepdims=True)
    ps = np.mean(np.abs(np.fft.rfft2(win * t)) ** 2, 0) / (win ** 2).sum()
    bins = [ps[(r >= i / 16) & (r < (i + 1) / 16)].mean() for i in range(8)]
    return [float(v / np.mean(bins)) for v in bins]


def sources(img, sigma, blank, fwhm_px):
    """Peaks above 5 sigma in a PSF-matched image, with aperture photometry."""
    k = max(.7, fwhm_px / 2.355)
    sm = gaussian_filter(np.nan_to_num(img), k)
    noise = mad(sm[blank]) if blank.sum() > 100 else sigma
    peaks = (sm == maximum_filter(sm, 5)) & (sm > 5 * noise)
    ys, xs = np.nonzero(peaks)
    r = max(2., 1.5 * fwhm_px)
    out = []
    h, w = img.shape
    for y, x in zip(ys, xs):
        if y < 12 or x < 12 or y >= h - 12 or x >= w - 12:
            continue
        rr = int(np.ceil(r))
        cut = img[y - rr:y + rr + 1, x - rr:x + rr + 1]
        yy, xx = np.mgrid[-rr:rr + 1, -rr:rr + 1]
        flux = float(np.nansum(cut[yy * yy + xx * xx <= r * r]))
        if flux > 0:
            out.append((y, x, flux, float(img[y, x])))
    return out


def half_light_fwhm(img, y, x, half=7):
    """FWHM from the area above half maximum after 4x bilinear upsampling."""
    cut = img[y - half:y + half + 1, x - half:x + half + 1]
    if cut.shape != (2 * half + 1, 2 * half + 1) or not np.all(np.isfinite(cut)):
        return np.nan
    cut = cut - np.median(np.r_[cut[0], cut[-1], cut[:, 0], cut[:, -1]])
    g = np.linspace(0, 2 * half, 8 * half + 1)
    up = map_coordinates(cut, np.meshgrid(g, g, indexing="ij"), order=1)
    peak = up.max()
    if peak <= 0:
        return np.nan
    lab, _ = label(up >= .5 * peak)
    core = lab == lab[np.unravel_index(up.argmax(), up.shape)]
    return float(2 * np.sqrt(core.sum() / 16 / np.pi))


def stats(img, scale, fwhm_guess, star_peak=None):
    img = img - background(img)
    blank = blank_mask(img)
    sigma = mad(img[blank])
    res = {"sigma": float(sigma), "sb1sigma": float(22.5 - 2.5 * np.log10(sigma / scale ** 2)) if sigma > 0 else None,
           "corr": correlation(img, blank), "psd": spectrum(img, blank), "blank": float(blank.mean())}
    src = sources(img, sigma, blank, fwhm_guess)
    area = img.size * (scale / 3600) ** 2
    mags = np.array([22.5 - 2.5 * np.log10(s[2]) for s in src])
    res["n_sources_per_deg2"] = float(len(src) / area)
    if len(mags):
        edges = np.arange(np.floor(mags.min()), np.ceil(mags.max()) + .5, .5)
        hist, _ = np.histogram(mags, edges)
        res["counts"] = {"edges": edges.tolist(), "per_deg2_per_mag": (hist / area / .5).tolist()}
        res["turnover_mag"] = float(edges[np.argmax(hist)] + .25)
    # Compact, isolated, high-S/N sources trace the stellar PSF.
    sizes = []
    peakmax = max([s[3] for s in src], default=0)
    for y, x, flux, peak in src:
        if peak > 40 * sigma and peak < .3 * peakmax:
            f = half_light_fwhm(img, y, x)
            if np.isfinite(f):
                sizes.append(f)
    sizes = np.sort(sizes)
    if sizes.size >= 3:
        low = sizes[:max(3, sizes.size // 4)]
        res["psf_fwhm_px"] = float(np.median(low))
        res["psf_fwhm_arcsec"] = float(np.median(low) * scale)
        res["psf_n"] = int(sizes.size)
    # Saturation: the brightest source's plateau and column elongation.
    if src:
        y, x, flux, peak = max(src, key=lambda s: s[3])
        cut = img[max(0, y - 40):y + 41, max(0, x - 40):x + 41]
        top = np.nanmax(cut)
        res["brightest_peak"] = float(top)
        res["brightest_mag"] = float(22.5 - 2.5 * np.log10(max(flux, 1e-9)))
        res["plateau_px"] = int((cut >= .98 * top).sum())
        m = cut > .1 * top
        yy, xx = np.nonzero(m)
        res["elong_y_over_x"] = float((np.ptp(yy) + 1) / (np.ptp(xx) + 1)) if yy.size else None
    return res


def spikes(img, scale):
    """Azimuthal contrast of the brightest star between 6 and 30 FWHM-ish radii."""
    img = img - background(img)
    y, x = np.unravel_index(np.nanargmax(gaussian_filter(np.nan_to_num(img), 1)), img.shape)
    out = {}
    for r in (8, 16, 32):
        th = np.linspace(0, 2 * np.pi, 720, endpoint=False)
        ring = np.mean([map_coordinates(np.nan_to_num(img), [y + rr * np.sin(th), x + rr * np.cos(th)], order=1)
                        for rr in (r - 1, r, r + 1)], 0)
        base = np.median(ring)
        noise = mad(ring)
        prof = median_filter(ring, 3, mode="wrap")
        pk = (prof == maximum_filter(prof, 31, mode="wrap")) & (prof > base + 5 * max(noise, 1e-12))
        angles = sorted({int(round(np.degrees(t))) % 180 for t in th[pk]})
        out[str(r)] = {"angles_mod180": angles, "contrast": float(prof.max() / max(abs(base), 1e-12)),
                       "ring_median": float(base)}
    return out


def colours(imgs, scale, fwhm):
    """Median AB colour of compact high-S/N sources found in channel 1, in channel pairs."""
    keys = sorted(imgs)
    if len(keys) < 2:
        return {}
    ref = imgs[keys[0]] - background(imgs[keys[0]])
    blank = blank_mask(ref)
    src = sources(ref, mad(ref[blank]), blank, fwhm)
    src = sorted(src, key=lambda s: -s[2])[:200]
    out = {}
    for a, b in zip(keys, keys[1:]):
        A, B = imgs[a] - background(imgs[a]), imgs[b] - background(imgs[b])
        c = []
        for y, x, *_ in src:
            fa = A[y - 3:y + 4, x - 3:x + 4].sum()
            fb = B[y - 3:y + 4, x - 3:x + 4].sum()
            if fa > 0 and fb > 0:
                c.append(-2.5 * np.log10(fb / fa))
        out[f"{b}-{a}"] = float(np.median(c)) if c else None
    return out


def main():
    root, renders, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    result = {}
    for job, refs in REFERENCES.items():
        side = renders / f"{job}-field.json"
        if not side.exists():
            continue
        info = json.loads(side.read_text())
        n, scale = info["size"], info["scale"]
        cal = np.fromfile(renders / f"{job}-field-calibrated.f32", "<f4").reshape(3, n, n)
        star = np.fromfile(renders / f"{job}-star-calibrated.f32", "<f4").reshape(3, n, n)
        optics = np.fromfile(renders / f"{job}-star-optics.f32", "<f4").reshape(3, n, n)
        entry = {"render": {}, "reference": {}, "bands": info.get("bands"), "camera": info.get("camera"),
                 "seconds": info.get("seconds"), "stack": info.get("stack"), "native": info.get("native")}
        ref_imgs, ren_imgs = {}, {}
        for path, idx, ch, lab in refs:
            if HOLDOUT.search(path):
                continue
            meta = meta_for(root, path)
            arr = np.load(root / (path + ".npy"), mmap_mode="r")
            plane = np.array(arr[idx] if arr.ndim == 3 else arr, dtype=np.float64)
            k = to_nmgy(meta, idx, lab)
            if k is None:
                entry["reference"][f"{Path(path).name}:{lab}"] = {"note": "no zero point; level not comparable"}
                continue
            plane *= k
            if plane.shape[0] > 2048:
                c0, c1 = (plane.shape[0] - 2048) // 2, (plane.shape[1] - 2048) // 2
                plane = plane[c0:c0 + 2048, c1:c1 + 2048]
            rscale = meta["pixel_scale_arcsec"]
            fw = 3.0
            s = stats(plane, rscale, fw)
            s["scale"] = rscale
            entry["reference"][f"{Path(path).name}:{lab}"] = s
            ref_imgs.setdefault(Path(path).name, {})[ch] = plane
            if lab not in entry["render"]:
                r = stats(cal[ch].astype(np.float64), scale, fw)
                r["scale"] = scale
                r["channel"] = ch
                pk = optics[ch].astype(np.float64)
                r["psf_optics_fwhm_px"] = half_light_fwhm(pk, *np.unravel_index(np.argmax(pk), pk.shape))
                r["psf_optics_fwhm_arcsec"] = r["psf_optics_fwhm_px"] * scale
                r["spikes"] = spikes(star[ch].astype(np.float64), scale)
                entry["render"][lab] = r
                ren_imgs[ch] = cal[ch].astype(np.float64)
        entry["colour_render"] = colours(ren_imgs, scale, 3.0)
        entry["colour_reference"] = {k: colours(v, scale, 3.0) for k, v in ref_imgs.items() if len(v) > 1}
        result[job] = entry
        print(job, "done", flush=True)
    out.write_text(json.dumps(result, indent=1, default=float))


if __name__ == "__main__":
    main()
