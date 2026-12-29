"""Reduce STPSF 2.3.0 pupils and optical path differences to portable samples."""
import os
import socket
from pathlib import Path
import numpy as np
from astropy.io import fits
import base64
import glob
import json
from scipy.ndimage import distance_transform_edt


def binning(a, n):
    return a.reshape(n, 1024 // n, n, 1024 // n).mean((1, 3))


def offline(*args, **kwargs):
    raise RuntimeError("Calibration is offline")


def encode(a):
    return base64.b64encode(a.tobytes()).decode()


def mask(a):
    # Runs of four-bit amplitudes, with one-byte extensions for long runs.
    v = np.rint(binning(a, 512) * 15).astype(int).ravel()
    i = np.r_[0, np.flatnonzero(np.diff(v)) + 1, len(v)]
    result = bytearray()
    for start, count in zip(i, np.diff(i)):
        result.append(int(16 * v[start] + min(count - 1, 15)))
        if count >= 16:
            count -= 16
            while count >= 255:
                result.append(255)
                count -= 255
            result.append(int(count))
    return base64.b64encode(result).decode()


def phase(a, z, n, rms):
    # Average over transmitting samples only. Extend the nearest phase across
    # dark edges so interpolation does not introduce spurious zero OPD there.
    weight = binning(a, n)
    h = binning(a * z, n) / np.maximum(weight, 1e-8)
    h = h[
        tuple(
            distance_transform_edt(
                weight < 0.15, return_distances=False, return_indices=True
            )
        )
    ]
    h -= np.average(h, weights=weight)

    h[distance_transform_edt(weight == 0) > 2] = 0
    # Rare extreme samples in partial edge cells need not set the quantizer.
    q = max(1, int(np.ceil(np.percentile(abs(h), 99.9) / 127)))
    h = np.clip(h, -127 * q, 127 * q)
    return dict(
        step=q, rms=round(float(rms), 2), data=encode(np.rint(h / q).astype("i1"))
    )


masks = {}
maps = {}


def roman():
    hf = (
        np.mean(
            [fits.getdata(p) for p in sorted(root.glob("WFI/aberrations/*fits"))],
            axis=0,
        )
        * 1e9
    )
    y, x = np.indices((64, 64)) + 0.5 - 32
    basis = poppy.zernike.zernike_basis(
        210, rho=np.hypot(x, y) / 32 * 2.36 / 2.36312, theta=np.arctan2(y, x), outside=0
    )
    for path in sorted(root.glob("WFI/aberrations/*.csv")):
        name = path.name.split("_")[0]
        if name == "PRISM":
            continue
        key = "Grism" if name.startswith("GRISM") else name
        if key not in masks:
            counts = np.zeros((1024, 1024), dtype="u2")
            files = sorted(root.glob(f"WFI/pupils/*_{key}_*.fits.gz"))
            assert len(files) == 18
            for p in files:
                counts += fits.getdata(p).sum(0, dtype="u2")
            # Majority shape avoids blurring the stop over 450 fields.
            a = (counts >= 225)[::-1, ::-1]
            masks[key] = mask(a)
        rows = np.loadtxt(path, delimiter=",", skiprows=1)
        centre = np.unique(rows[:, 12])
        rows = rows[rows[:, 12] == centre[len(centre) // 2]]
        z = rows[:, 18 if key != "Grism" else 17 :] * 1e9

        def terms(zz):
            return np.einsum("i,ijk->jk", zz, basis[3 : 3 + len(zz)])

        mean = z.mean(0)
        h = terms(mean) + binning(hf, 64)

        def rms(r):
            return np.sqrt(np.mean(r[:, 13] ** 2))

        field = []
        for i in range(1, 19):
            select = rows[:, 10] == i
            diff = (z[select].mean(0) - mean)[:8]
            field.append([round(rms(rows[select]), 2), *np.round(diff, 2)])
        # Reconstruct in the WFI pupil frame, then apply the two axis inversions.
        maps[name] = dict(
            **phase(
                a, np.repeat(np.repeat(h[::-1, ::-1], 16, 0), 16, 1), 64, rms(rows)
            ),
            sca=field,
        )
        print(name, a.mean(), maps[name]["rms"], len(masks[key]), flush=True)


def propagate():
    for key, inst, filt, lam, dets in [
        (
            "SW",
            stpsf.NIRCam(),
            "F200W",
            2,
            [("NRC" + m + str(n), (1024, 1024)) for m in "AB" for n in range(1, 5)],
        ),
        (
            "LW",
            stpsf.NIRCam(),
            "F356W",
            3.56,
            [
                ("NRC" + m + "5", (x, y))
                for m in "AB"
                for x in [512, 1536]
                for y in [512, 1536]
            ],
        ),
        (
            "MIRI",
            stpsf.MIRI(),
            "F770W",
            7.7,
            [
                ("MIRIM", xy)
                for xy in [(512, 512), (300, 300), (750, 300), (300, 750), (750, 750)]
            ],
        ),
    ]:
        inst.filter = filt
        for det, pos in dets:
            path = f"{key}-{det}-{pos[0]}-{pos[1]}.npz"
            inst.detector = det
            inst.detector_position = pos
            s = inst.get_optical_system()
            w = s.input_wavefront(lam * 1e-6)
            for p in s.planes[:-1]:
                w.propagate_to(p)
                w *= p
            a = np.clip(w.amplitude, 0, 1)
            z = w.phase * lam * 1000 / (2 * np.pi)
            print(path, w.pixelscale, a.shape, a.mean(), z[a > 0.7].std(), flush=True)
            np.savez(path, amp=a.astype("f"), nm=z.astype("f"))


def webb():
    for key in ["SW", "LW", "MIRI"]:
        files = sorted(glob.glob(key + "-*.npz"))
        assert len(files) == (5 if key == "MIRI" else 8)
        a = np.load(files[2 if key == "MIRI" else 0])["amp"]
        if key != "LW":
            masks[key] = mask(a)
        for module in [""] if key == "MIRI" else ["", "A", "B"]:
            fields = [np.load(p) for p in files if "NRC" + module in p or not module]
            z = np.stack([f["nm"] for f in fields])
            valid = np.stack([f["amp"] > 0.5 for f in fields])
            z = np.where(valid, z, 0)
            rms = np.sqrt(np.mean([np.var(m[v]) for m, v in zip(z, valid)]))
            maps[key + module] = phase(
                a, z.sum(0) / np.maximum(valid.sum(0), 1), 128, rms
            )
            print(key, module, a.mean(), rms, flush=True)


if __name__ == "__main__":
    root = Path(os.environ["STPSF_PATH"])
    assert (root / "version.txt").read_text().strip() == "2.3.0"
    socket.socket.connect = offline
    import stpsf
    import poppy

    poppy.conf.use_cupy = False
    poppy.conf.use_opencl = False
    roman()
    propagate()
    webb()
    Path("stpsf.json").write_text(
        json.dumps(dict(masks=masks, maps=maps), indent=2) + "\n"
    )
