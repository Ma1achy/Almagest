"""The galaxy record from Python. One law, one code: this calls the
renderer's own TypeScript (src/photometric/census) through Node 22.15+,
which runs it as it stands. No install, no copy, no second version.

    import census
    g = census.record(ids, Mh, z)            # arrays in, dict of arrays out
    g = census.record(ids, Mh, z, infall=t)  # satellites: mass at infall, time of infall in Gyr (NaN: none)
    g = census.record(ids, None, z, path=(times, logM))   # growth from your own trees
    g["past"]["rate"][i, k]                  # with past=True: star formation history, times census.TIMES
"""
from __future__ import annotations
import functools
import json
import pathlib
import subprocess
import numpy as np

_JS = str(pathlib.Path(__file__).with_name("bridge.mjs"))


@functools.lru_cache(maxsize=None)
def _shape():
    return json.loads(subprocess.run(["node", _JS, "--fields"], check=True, capture_output=True).stdout)


def times():
    """Edges of the time ladder, Gyr after the start."""
    return np.array(_shape()["times"])


def kinds():
    return _shape()["kinds"]


def _age(z):
    om, h = 0.3111, 0.6766
    ol = 1 - om
    return 2 / (3 * np.sqrt(ol)) * 9.77792 / h * np.arcsinh(np.sqrt(ol / om) * (1 + np.asarray(z, float)) ** -1.5)


def record(ids, Mh, z, t=None, infall=None, speed=0.0, path=None, past=False):
    """ids: 64-bit names. Mh: halo mass (Msun, 200 x critical) at redshift z. t: time asked for, Gyr
    after the start (default: that of z). speed: growth over the mean one, 0 for the name's own."""
    ids = np.atleast_1d(np.asarray(ids, np.uint64))
    n = len(ids)
    f = lambda v: np.broadcast_to(np.asarray(v, float), n)
    k = 0 if path is None else np.asarray(path[0]).shape[-1]
    a = np.empty((n, 7 + 2 * k))
    a[:, 0] = (ids >> np.uint64(32)).astype(float)
    a[:, 1] = (ids & np.uint64(0xFFFFFFFF)).astype(float)
    a[:, 2], a[:, 3], a[:, 5] = f(1e12 if Mh is None else Mh), f(z), f(speed)
    a[:, 4] = f(_age(z) if t is None else t)
    a[:, 6] = f(np.nan if infall is None else infall)
    if k:
        a[:, 7:7 + k], a[:, 7 + k:] = path
    s = _shape()
    raw = subprocess.run(["node", _JS] + (["--past"] if past else []), check=True, stdout=subprocess.PIPE,
                         input=np.concatenate([[n, 7 + 2 * k, k], a.ravel()]).astype("<f8").tobytes()).stdout
    o = np.frombuffer(raw, "<f8").reshape(n, -1)
    g = {name: o[:, i] for i, name in enumerate(s["fields"])}
    g["id"] = ids
    if past:
        q = o[:, len(s["fields"]):].reshape(n, len(s["past"]), -1)
        g["past"] = {name: q[:, i] for i, name in enumerate(s["past"])}
    return g
