"""Small public fixtures. Repacked archives are checked by decoded data in fixtures.py."""

from pathlib import Path
import subprocess
import sys

VIEW = "https://www.legacysurvey.org/viewer/"
URLS = {
    "native.fits": VIEW
    + "cutout.fits?ra=35.1&dec=-4.1&layer=ls-dr10&size=96&bands=grz&subimage",
    "psf.fits": VIEW + "coadd-psf/?ra=35.1&dec=-4.1&layer=ls-dr10&bands=grz",
    "test.tgz": VIEW + "exposures-tgz/?ra=35.1&dec=-4.1&size=80&layer=ls-dr10",
    "visits.fits": VIEW
    + "fits-cutout?ra=35.1&dec=-4.1&size=192&pixscale=0.262&bands=grz&layer=ls-dr10",
    "p330e.fits": "https://archive.stsci.edu/hlsps/reference-atlases/cdbs/calspec/p330e_stiswfcnic_003.fits",
    "gd71.fits": "https://archive.stsci.edu/hlsps/reference-atlases/cdbs/calspec/gd71_stiswfcnic_004.fits",
}


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    for name, url in URLS.items():
        dest = folder / name
        if dest.exists():
            continue
        partial = dest.with_suffix(".part")
        subprocess.run(
            ["curl", "-fsSL", "--retry", "2", "--max-time", "900", "-o", partial, url],
            check=True,
        )
        partial.replace(dest)
