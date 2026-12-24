"""Fetch same-centre independent Pan-STARRS stacks for the stellar panel."""
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
from pathlib import Path
import sys
from subprocess import check_output

import numpy as np
from astropy.io import fits

INDICES = [9, 107, 84, 99, 56, 66, 88, 89, 18, 38, 15, 28]
BASE = "https://ps1images.stsci.edu/cgi-bin/"


def download(url):
    return check_output(["curl", "-fsSL", "--retry", "2", "--max-time", "90", url])


def fetch(pair):
    i, j = pair
    c = j["catalogue"]
    size = max(800, 2 * int(0.62 * j["size"] * j["scale"] / 0.25))
    query = f"ra={c['ra']}&dec={c['dec']}"
    if all((folder / f"{i}{b}.fits").exists() for b in "rz"):
        return
    rows = download(BASE + "ps1filenames.py?" + query + "&filters=rz")
    files = {r.split()[4]: r.split()[7] for r in rows.decode().splitlines()[1:]}
    for b in "rz":
        path = folder / f"{i}{b}.fits"
        if path.exists():
            continue
        url = BASE + f"fitscut.cgi?{query}&size={size}&format=fits&red={files[b]}"
        data = download(url)
        fits.HDUList.fromstring(data)
        path.write_bytes(data)
        print(i, b, flush=True)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    jobs = json.load(gzip.open("gallery.json.gz"))
    with ThreadPoolExecutor(4) as pool:
        list(
            pool.map(
                fetch,
                [(i, jobs[i]) for i in INDICES],
            )
        )

    import csv
    from scipy.ndimage import gaussian_filter
    from prepare import reference

    def profile(a, scale, j):
        n = a.shape[-1]
        y, x = np.indices((n, n)) - (n - 1) / 2
        uv = (x + 1j * y) * np.exp(-1j * np.radians(j["pa"]))
        h = 0.55 * j["params"]["kpcPerUnit"] / j["kpc_px"] * j["scale"]
        radius = np.hypot(uv.real, uv.imag / j["axis_ratio"]) * scale / h
        sky = np.abs(uv) * scale > 0.46 * j["size"] * j["scale"]
        sky &= np.abs(uv) * scale < 0.6 * j["size"] * j["scale"]
        sky &= np.maximum(abs(x), abs(y)) * scale < 0.5 * j["size"] * j["scale"]
        # Partial skycells and masked stars are missing data, not zeros.
        sigma = (0, 0.055 * h / scale, 0.055 * h / scale)
        weight = gaussian_filter(np.isfinite(a).astype(float), sigma)
        filtered = gaussian_filter(np.where(np.isfinite(a), a, 0), sigma)
        a = filtered / np.where(weight > 0.8, weight, np.nan) / scale**2
        a -= np.nanmedian(a[:, sky], axis=1)[:, None, None]

        def flux(mask):
            return np.nanmedian(a[:, mask], axis=1)

        z, r = flux(abs(radius - 3) < 0.125)
        zo, ro = flux(abs(radius - 4.25) < 0.25)
        return [z, r, zo, ro, 2.5 * np.log10(z / r) if min(z, r) > 0 else np.nan]

    with open(folder / "sky.csv", "w") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(
            [
                "name",
                "dec",
                *[
                    s + k
                    for s in ("legacy_", "ps1_")
                    for k in ("z3", "r3", "z4", "r4", "rz")
                ],
            ]
        )
        for i in INDICES:
            j = jobs[i]
            planes = []
            for b in "zr":
                a, h = fits.getdata(folder / f"{i}{b}.fits", header=True)
                planes.append(a[::-1] * 0.1 / h["EXPTIME"])
            writer.writerow(
                [
                    j["name"],
                    j["catalogue"]["dec"],
                    *profile(reference(j)[:2], j["scale"], j),
                    *profile(np.stack(planes), 0.25, j),
                ]
            )
