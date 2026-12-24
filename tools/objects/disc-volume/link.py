"""Puts the sibling reference folders on the import path. compact-objects/disc.py and lensing-system/path.py keep their names.
Also gives numba's kept code a folder named after the sources: numba looks only at the file a function stands in, so after a change in swirl.py the functions
elsewhere that call it went on running the old one. Import this before anything from numba is used."""
import glob, hashlib, os, sys
import numba
_H = os.path.dirname(os.path.abspath(__file__)); _D = [_H] + [os.path.join(_H, '..', n) for n in ('compact-objects', 'disc-elements', 'lensing-system')]
for _p in _D[1:] + _D[:1]:
    if _p not in sys.path: sys.path.insert(0, _p)
_h = hashlib.sha1()
for _f in sorted(f for p in _D for f in glob.glob(os.path.join(p, '*.py'))): _h.update(open(_f, 'rb').read())
numba.config.CACHE_DIR = os.path.join(_H, '__pycache__', 'numba-' + _h.hexdigest()[:12]); os.makedirs(numba.config.CACHE_DIR, exist_ok=True)
