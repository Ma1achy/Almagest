"""Audit disjoint sky tiles. See photoreal-deep-field.md for data preparation.

Usage: python3 tools/field-population.py REFERENCE_FIELDS CACHE OUTPUT [RAW_DIR]
Use a fresh cache after changing input mosaics, masking or rendering.
"""
import csv, json, sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageDraw, ImageFont
from field_sky import (
    blank_sky,
    correlated,
    spectrum,
    stretch,
    subtract_sky,
    synthesis_power,
)

root, cache, out = map(Path, sys.argv[1:4])
raw = Path(sys.argv[4]) if len(sys.argv) > 4 else cache
zp = {814: 25.937, 775: 25.65, 606: 26.489, 435: 25.652}


def read(p):
    return np.load(cache / (p + ".npy"), mmap_mode="r")


def datasets():
    for f in ["cos", "egs", "uds", "gn", "gs"]:
        bands = [814, 606]
        yield f, "xdf", bands, [read(f + str(b) + "drz") for b in bands]
    for f in ["goodsn", "goodss"]:
        bands = [775, 606, 435]
        yield f, "goods", bands, [read(f + str(b)) for b in bands]
    for f in ["abell2744", "macs0416"]:
        bands = [814, 606, 435]
        yield f, "xdf", bands, [read(f + "_" + str(b)) for b in bands]
    for f in ["ceers", "jades"]:
        bands = [200, 150, 115]
        yield f, "jades", bands, [
            np.load(root / f"{f}_f{b}w.npy", mmap_mode="r") for b in bands
        ]
    for f, bands in [("primer", [444, 200, 150]), ("cosmos_web", [444, 277, 150])]:
        yield f, f.split("_")[0], bands, [read(f + str(b)) for b in bands]
    for b in (814, 606, 435):
        if (cache / f"{b}.fits").stat().st_size != 441002880:
            raise ValueError(f"Incomplete 30 mas XDF F{b}W mosaic")
    yield "xdf", "xdf", [814, 606, 435], [
        np.memmap(
            cache / f"{b}.fits",
            mode="r",
            offset=2880,
            dtype=">f4",
            shape=(10500, 10500),
        )
        for b in (814, 606, 435)
    ]


def photometry(a, mask, ps):
    blur, pix = stretch(a)
    x = pix[mask].astype(float)
    linear = a[mask] * 1e6
    lum = x @ ([0.2126, 0.7152, 0.0722] if len(x[0]) == 3 else [0.5, 0.5])

    def q(z):
        return np.percentile(z, [5, 16, 50, 84, 95])

    summary = dict(
        linear=linear.std(0),
        bias=linear.mean(0),
        blur=blur[mask].std(0) * 1e6,
        display=np.sqrt((x * x).mean(0)),
        sigma=x.std(0),
        black=q(lum),
        zero=(lum == 0).mean(),
        chroma=q(x.max(1) - x.min(1)),
        red=(x[:, 0] > x[:, 1:].max(1)).mean(),
        excess=q(x[:, 0] - x[:, 1:].mean(1)),
        psd=ps * 1e12,
    )
    return summary, pix


def records(f, kind, bands, arrays):
    acs = kind in ("xdf", "goods")
    scale = (
        10 ** (0.4 * (22.5 - np.array([zp[b] for b in bands])))
        if acs
        else 1e6 * ((0.03 if kind == "jades" else 0.0312) / 206265) ** 2 / 3.631e-6
    )
    h, w = arrays[0].shape
    n = 160 if f == "cosmos_web" else 192
    positions = [(y, x) for y in range(0, h - n + 1, n) for x in range(0, w - n + 1, n)]
    if f == "cosmos_web":
        positions = [(y, x) for y in (590,) for x in range(0, w - n + 1, n)]
    np.random.default_rng(401).shuffle(positions)
    result = []
    for y, x in positions:
        a = np.stack([im[y : y + n, x : x + n] for im in arrays], axis=2).astype("f")
        if not np.isfinite(a).all() or (a == 0).mean() > 0.001:
            continue
        a *= scale
        a -= np.median(a, axis=(0, 1))
        mask = blank_sky(a)
        if mask.mean() < 0.4:
            continue
        ps = spectrum(a, mask)
        if ps is None:
            continue
        stats, pix = photometry(a, mask, ps)
        result.append((y, x, stats, pix))
        if len(result) >= (160 if f == "xdf" else 36):
            break
    print(f, len(result), flush=True)
    return result


def flat(d):
    return {
        k + "".join("_" + str(i) for i in idx): float(np.asarray(v)[idx])
        for k, v in d.items()
        for idx in np.ndindex(np.shape(v))
    }


def save(rows, name):
    with open(out / name, "w") as file:
        writer = csv.DictWriter(
            file, fieldnames=list(dict.fromkeys(k for row in rows for k in row))
        )
        writer.writeheader()
        writer.writerows(rows)


def exposure(f, b, y, x):
    file = cache / f"{f}{b}exp.npy"
    if file.exists():
        a = np.load(file, mmap_mode="r")
        return float(
            np.median(a[y // 192 if f == "jades" else slice(None), x : x + 192])
        )
    return None


def audit():
    rows = []
    groups = []
    for f, kind, bands, arrays in datasets():
        file = cache / (f + "-calibration.npz")
        if not file.exists():
            data = records(f, kind, bands, arrays)
            np.savez(
                file,
                xy=[p[:2] for p in data],
                pixels=[p[3] for p in data],
                **{k: np.stack([p[2][k] for p in data]) for k in data[0][2]},
            )
        # Stratify by geometric mean noise to balance exposure gradients.
        a = dict(np.load(file))
        order = np.argsort(np.log(a["linear"]).mean(1))
        for k in range(0, len(order) - 1, 4):
            order[k : k + 2] = order[k : k + 2][::-1]
        a = {k: v[order] for k, v in a.items()}
        groups.append((f, kind, bands, a))
        for j, (y, x) in enumerate(a["xy"]):
            stats = {k: v[j] for k, v in a.items() if k not in ("xy", "pixels")}
            times = {f"seconds_{i}": exposure(f, b, y, x) for i, b in enumerate(bands)}
            stats["rms"] = np.hypot(stats["linear"], stats["bias"])
            rows.append(
                dict(
                    field=f,
                    kind=kind,
                    bands="/".join(map(str, bands)),
                    y=y,
                    x=x,
                    split="test" if j % 2 else "fit",
                    **times,
                    **flat(stats),
                )
            )
    save(rows, "reference.csv")
    return groups


def instrument(kind):
    return "ACS" if kind in ("xdf", "goods") else "NIRCam"


def montage(groups):
    rng = np.random.default_rng(402)
    # Estimate source confusion left by all-pixel median subtraction.
    # Equal field weights. Winsorise the tail from bright objects.
    offsets = {}
    for f, kind, bands, a in groups:
        family = instrument(kind) if kind in ("xdf", "goods", "jades") else kind
        for c, b in enumerate(bands):
            v = a["bias"][::2, c]
            # The same SW filters span very different detection thresholds.
            # Pool the residual as a fraction of local noise in this family.
            if family == "NIRCam":
                v = v / a["linear"][::2, c]
            offsets.setdefault((family, b), []).append(
                np.clip(v, *np.percentile(v, [10, 90])).mean()
            )
    offsets = {k: float(np.mean(v)) for k, v in offsets.items()}
    # The large comparison uses the mean calibration depth for its pointing.
    sheet_offsets = offsets.copy()
    for f, kind, bands, a in groups:
        if f == "jades":
            for c, b in enumerate(bands):
                sheet_offsets["NIRCam", b] *= float(a["linear"][::2, c].mean())
    with open(out / "sky.json", "w") as file:
        json.dump(
            {f"{family}-{b}": v for (family, b), v in sheet_offsets.items()},
            file,
            indent=2,
        )
    canvas = Image.new("RGB", (1030, 60 + 206 * len(groups)), "#12161e")
    pen = ImageDraw.Draw(canvas)
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 17)
    pen.text(
        (12, 14),
        "Field     /     filters                     MAST             Almagest                  MAST             Almagest",
        font=font,
    )
    model = []
    for row, (f, kind, bands, a) in enumerate(groups):
        acs = instrument(kind) == "ACS"
        family = instrument(kind) if kind in ("xdf", "goods", "jades") else kind
        bias = np.array([offsets[family, b] for b in bands])
        power = np.median(a["psd"][::2] / a["linear"][::2, :, None] ** 2, axis=0)
        power = [synthesis_power(p) for p in power]
        size = {"xdf": 2560, "jades": 1536}.get(kind, 960)
        sky = np.memmap(
            raw / (kind + ".raw"), mode="r", dtype="f", shape=(size, size, 4)
        )
        n = a["pixels"].shape[1]
        origins = [
            (y, x) for y in range(0, size - n + 1, n) for x in range(0, size - n + 1, n)
        ]
        rng.shuffle(origins)
        top = 50 + 206 * row
        pen.multiline_text(
            (12, top + 50),
            f"{instrument(kind)}   {f}\n"
            + "/".join(map(str, bands))
            + ("  (RG)" if len(bands) == 2 else ""),
            font=font,
            spacing=8,
        )
        drawn = 0
        for j, sigma in enumerate(a["linear"][::2]):
            for y, x in origins:
                t = gaussian_filter(
                    sky[y : y + n, x : x + n, : len(bands)],
                    (1.35 if acs else 0.85,) * 2 + (0,),
                ).astype(float)
                for c, s in enumerate(sigma):
                    t[:, :, c] += correlated((n, n), power[c], rng) * s * 1e-6
                mask = blank_sky(t)
                ps = spectrum(t, mask)
                if mask.mean() >= 0.4 and ps is not None:
                    break
            else:
                raise ValueError(f)
            origins.remove((y, x))
            # Resample the field's confusion scatter about its fitted mean.
            residual = a["bias"][::2]
            if family == "NIRCam":
                residual = residual / a["linear"][::2]
            target = bias + residual[j] - residual.mean(0)
            subtract_sky(t, mask, target * sigma if family == "NIRCam" else target)
            stats, pix = photometry(t, mask, ps)
            stats["rms"] = np.hypot(stats["linear"], stats["bias"])
            model.append(
                dict(
                    field=f,
                    kind=kind,
                    bands="/".join(map(str, bands)),
                    y=y,
                    x=x,
                    **flat(stats),
                )
            )
            if drawn < 2 and 2 * j + 1 < len(a["xy"]):
                for i, p in enumerate([a["pixels"][2 * j + 1], pix]):
                    if len(bands) == 2:
                        p = np.dstack((p, p[:, :, 1]))
                    canvas.paste(Image.fromarray(p), (213 + drawn * 410 + i * 196, top))
                drawn += 1
    save(model, "model.csv")
    canvas.save(out / "fields.png")


montage(audit())
