"""Fetch the reference cutouts for tools/real-galaxies/fields.json from the
Legacy Surveys viewer (public, no account): GALEX FUV/NUV, SDSS gri,
unWISE W1/W2 and the WISE 12 um WSSA dust map, as linear FITS on the same grid as the render.
Store them in scratch only, never in the repo.

    python3 -I tools/real-galaxies/fetch_refs.py <out-dir> [id ...]
"""
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

LAYERS = {'galex': 'galex', 'optical': 'sdss', 'wise12': 'unwise-neo7', 'wise3': 'wssa'}
URL = 'https://www.legacysurvey.org/viewer/cutout.{ext}'


def fetch(out, ident, field):
    d = out / ident
    d.mkdir(parents=True, exist_ok=True)
    for name, layer in LAYERS.items():
        for ext in ('fits', 'jpg'):
            target = d / f'{name}.{ext}'
            if target.exists() and target.stat().st_size > 1000:
                continue
            q = urllib.parse.urlencode({'ra': field['ra'], 'dec': field['dec'], 'layer': layer,
                                        'pixscale': field['pixscale'], 'width': field['size'],
                                        'height': field['size']})
            req = urllib.request.Request(URL.format(ext=ext) + '?' + q, headers={'User-Agent': 'reference-fetch/1.0'})
            for attempt in range(3):
                try:
                    target.write_bytes(urllib.request.urlopen(req, timeout=300).read())
                    print(ident, name, ext, target.stat().st_size)
                    break
                except OSError as error:  # HTTP 504s from the cutout service
                    print(ident, name, ext, 'attempt', attempt + 1, error)
                    time.sleep(10 * (attempt + 1))
            time.sleep(1)


if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1])
    fields = json.loads((pathlib.Path(__file__).parent / 'fields.json').read_text())
    for ident in sys.argv[2:] or fields:
        fetch(out, ident, fields[ident])
