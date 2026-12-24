"""Inner 60 x 40 degrees, 10 arcmin grid, common 0.33 degree Gaussian sigma."""

import numpy as np
from PIL import Image
from pathlib import Path
from scipy.ndimage import (
    gaussian_filter as blur,
    map_coordinates,
    label,
    convolve,
    maximum_filter,
    distance_transform_edt,
)
from skimage.morphology import skeletonize
import sys

latitude, longitude = np.mgrid[120:-120:-1, 180:-180:-1] / 6


def project(a):
    h, w = a.shape[:2]
    f = h / 2 / np.tan(np.radians(34))
    j = np.radians(longitude)
    xy = [
        h / 2 - f * np.tan(np.radians(latitude)) / np.cos(j) - 0.5,
        w / 2 - f * np.tan(j) - 0.5,
    ]
    return (
        map_coordinates(a, xy, order=1)
        if a.ndim == 2
        else np.stack([project(c) for c in a.transpose(2, 0, 1)], -1)
    )


def dust(a):
    a = np.asarray(a, float)
    a = a[
        tuple(
            distance_transform_edt(
                ~np.isfinite(a), return_distances=False, return_indices=True
            )
        )
    ]
    a = np.log(np.maximum(a, 0.001 * np.median(a)))
    # Average the windowed longitudinal power, then fit wavelengths
    # between 1.5 and 10 degrees. Include the same beam in every fit.
    z = blur(a, 2)
    plane = z[72:168]
    pw = np.mean(
        abs(np.fft.rfft((plane - plane.mean(1, keepdims=True)) * np.hanning(360))) ** 2,
        0,
    )
    slope = np.polyfit(np.log(np.arange(6, 41)), np.log(pw[6:41]), 1)[0]
    d = z - blur(z, 10)
    s = skeletonize((d > 0.15) & (abs(latitude) < 8))
    nodes = s & (convolve(s.astype(int), np.ones((3, 3))) >= 4)
    profile = z.mean(1)
    u = np.exp(profile - profile.max())
    return [
        slope,
        s.sum() / 6,
        label(nodes, np.ones((3, 3)))[1],
        (u > 0.5).sum() / 6,
        *[u[abs(latitude[:, 0]) == i].mean() for i in [0, 3, 6, 12]],
    ]


def light(a):
    r, g, blue = blur(a.astype(float), (2, 2, 0)).transpose(2, 0, 1)
    y = (r + g + blue) / 3
    d = np.log((blur(y, 12) + 1) / (y + 1))
    edge = (d > 0.06) & (d < 0.22) & (abs(latitude) < 8)
    c = r - blue
    return [
        np.median((c - blur(c, 12))[edge]),
        *[y[(abs(abs(latitude) - i) < 0.5)].mean() / y.mean() for i in [0, 3, 6, 12]],
    ]


def line(a):
    z = blur(a.astype(float), 2)
    if np.percentile(z, 90) <= 0:
        return [0] * 5
    z = np.arcsinh(z / np.percentile(z, 90))
    d = z - blur(z, 12)
    peaks = (d == maximum_filter(d, 9)) & (d > 0.4) & (abs(latitude) < 8)
    yy, xx = np.where(peaks)
    t = np.pi * np.arange(8) / 4
    ray = np.array([np.sin(t), np.cos(t)])[:, :, None] * np.arange(31)
    sample = map_coordinates(
        d, np.array([yy, xx])[:, :, None, None] + ray[:, None], order=1
    )
    size = np.argmax(
        np.concatenate(
            (sample < 0.5 * d[peaks, None, None], np.ones((*sample.shape[:2], 1))), 2
        ),
        2,
    )
    return (
        [
            len(yy),
            *np.percentile((np.median(size, 1) - 0.5) / 3, [50, 90]),
            *np.percentile(d[peaks], [50, 90]),
        ]
        if len(yy)
        else [0] * 5
    )


def measures(root, field):
    p = root / ("desktop" + field)
    a = project(np.asarray(Image.open(str(p) + ".png").convert("RGB"), float))

    def tap(stage):
        return project(
            np.fromfile(str(p) + stage + ".bin", "<f4").reshape(-1, 600, 900)[0]
        )

    return dust(tap("tauV")), line(tap("raster")), light(a)


def report(rows):
    for field, values in rows.items():
        print(field, *(f"{x:.2f}" for x in values), sep=",")


if __name__ == "__main__":
    refs = Path(sys.argv[1])
    print("sample,slope,length_deg,junctions,width_deg,tau0,tau3,tau6,tau12")
    report({i: dust(np.load(refs / (i + ".npy"))) for i in ["planck", "iras", "tge"]})
    models = {
        Path(d).name + "-" + r: measures(Path(d), r)
        for d in sys.argv[2:]
        for r in ["1.2", "1.9", "2.6", "above"]
    }
    report({k: v[0] for k, v in models.items()})
    print("sample,count,diameter50_deg,diameter90_deg,excess50,excess90")
    report({"composite": line(np.load(refs / "ha.npy"))})
    report({k: v[1] for k, v in models.items()})
    print("sample,edge_R-B,Y0,Y3,Y6,Y12")
    report(
        {
            i: light(np.asarray(Image.open(refs / (i + "-plane.png"))))
            for i in ["colour", "eso", "density"]
        }
    )
    report({k: v[2] for k, v in models.items()})
