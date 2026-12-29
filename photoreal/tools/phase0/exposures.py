"""Archive adapters for real visits and non-Legacy controls."""

import gzip
import io
import tarfile
from pathlib import Path
import sys

import numpy as np
from astropy.io import fits
from astropy.wcs import WCS
from prepare import ROOT


def archive(folder):
    with tarfile.open(folder / "test.tgz") as tar:
        files = {
            Path(i.name).name: tar.extractfile(i).read() for i in tar if i.isfile()
        }

    def read(key):
        return fits.open(io.BytesIO(files[key]))

    ccds = fits.open(io.BytesIO(gzip.decompress(files["survey-ccds-cutout.fits.gz"])))[
        1
    ].data
    coadd, h = fits.getdata(folder / "visits.fits", header=True)
    assert h["BANDS"].replace(",", "") == "grz"
    y, x = np.mgrid[66:126, 66:126]
    viewer = WCS(h, naxis=2).all_pix2world(x, y, 0)
    native = fits.open(folder / "native.fits")
    refpsf = fits.open(folder / "psf.fits")
    w = WCS(native[1].header)
    y, x = np.mgrid[14:82, 14:82]
    world = w.all_pix2world(x, y, 0)
    output = np.asarray(w.all_world2pix(*viewer, 0)) - 14
    for b in "grz":
        frames = []
        for r in ccds:
            if r["filter"] != b or r["ccd_cuts"]:
                continue
            f = r["image_filename"]
            sci = read(f)[int(r["image_hdu"])]
            iv = read(f.replace("ooi", "oow"))[1].data
            dq = read(f.replace("ooi", "ood"))[1].data
            psf = read(f.replace("_ooi_.fits", "-psfimg.fits"))[0].data.astype(float)
            scale = float(r["exptime"]) * 10 ** (0.4 * (float(r["ccdzpt"]) - 22.5))
            ccd = WCS(sci.header)
            # legacypipe image.py get_wcs, tangent-plane offsets in arcsec.
            ccd.wcs.crval += (
                np.array(
                    [
                        r["ccdraoff"] / np.cos(np.deg2rad(ccd.wcs.crval[1])),
                        r["ccddecoff"],
                    ]
                )
                / 3600
            )
            xy = ccd.all_world2pix(*world, 0)
            valid = (dq == 0) & (iv > 0) & np.isfinite(sci.data)
            flux = (sci.data.astype(float) - np.median(sci.data[valid])) / scale
            pad = [(0, 96 - size) for size in flux.shape]
            flux = np.pad(flux, pad)
            iv = np.pad(iv, pad)
            valid = np.pad(valid, pad)
            frames.append(
                dict(
                    sky_adu_sec=r["ccdskycounts"],
                    sig1=r["sig1"],
                    flux=np.where(valid, flux, 0),
                    weight=np.where(valid, iv * scale**2, 0),
                    xy=xy,
                    psf=psf / psf.sum(),
                    seconds=r["exptime"],
                    gain=(sci.header["GAINA"] + sci.header["GAINB"]) / 2,
                    adu=scale,
                    exp=r["expnum"],
                )
            )
        index = "grz".index(b)
        tile = native[1 + 2 * index]
        assert tile.header["BAND"] == refpsf[index].header["BAND"] == b
        np.savez(
            folder / f"{b}.npz",
            native=tile.data[14:82, 14:82],
            output=output,
            reference_psf=refpsf[index].data,
            real=coadd["grz".index(b), 66:126, 66:126],
            **{k: np.stack([row[k] for row in frames]) for k in frames[0]},
        )
    for file, key in [("gd71.fits", "standard"), ("p330e.fits", "p330e")]:
        star = fits.getdata(folder / file)
        np.save(folder / key, np.array([star["WAVELENGTH"], star["FLUX"]], float))
    for telescope, name in [
        ("hst", "hlsp_frontier_hst_wfc3-60mas_abell2744-par2_f105w_v1.0_drz.fits"),
        ("jwst", "jw01180-o018_t014_nircam_clear-f200w_i2d.fits"),
    ]:
        with fits.open(ROOT / "lanes" / telescope / "data" / name) as hd:
            f = hd["SCI"] if "SCI" in hd else hd[0]
            h = f.header
            if telescope == "hst":
                assert h["BUNIT"] == "ELECTRONS/S"
                jy = h["PHOTFNU"]
            else:
                assert h["BUNIT"] == "MJy/sr"
                jy = h["PIXAR_SR"] * 1e6
            cy, cx = np.array(f.shape) // 2
            if telescope == "jwst":
                cy, cx = 1200, 3000
            a = (
                f.section[cy - 512 : cy + 512, cx - 512 : cx + 512].astype(float)
                * jy
                / 3.631e-6
            )
            print(telescope, np.mean(~np.isfinite(a)), np.mean(a == 0))
            np.save(folder / telescope, a)


if __name__ == "__main__":
    archive(Path(sys.argv[1]))
