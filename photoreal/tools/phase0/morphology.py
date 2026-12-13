"""Condition the Legacy replay on observations and score independent image taps."""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.optimize import nnls

from fixtures import digest


def measure(image, j):
    """Fixed reference aperture in both images. R-band log-polar harmonics."""
    n = j["size"]
    h = 0.55 * j["params"]["kpcPerUnit"] / j["kpc_px"]
    y, x = np.indices((n, n)) - (n - 1) / 2
    sky = np.median(image[np.hypot(x, y) > 0.46 * n])
    f = gaussian_filter(image.astype(float) - sky, max(0.8, 0.05 * h))
    q = max(0.2, j["axis_ratio"])
    pa = np.radians(j["pa"])
    theta = np.arange(180) * np.pi / 90
    ray = (np.cos(theta) + 1j * q * np.sin(theta)) * np.exp(1j * pa)

    def polar(radius):
        u = (n - 1) / 2
        z = radius[:, None] * ray * h
        return map_coordinates(f, [u + z.imag, u + z.real], order=1)

    # Winsorise isolated foreground stars in each annulus.
    r = np.linspace(0.05, 3.8, 76)
    a = polar(r)
    profile = np.median(a, axis=1)
    # Nonnegative two-component light proxy. Compare grids of exponential
    # disc scale and compact n=2 bulge effective radius, flux integrated
    # only inside the measurement aperture.
    best = np.inf
    for scale in np.arange(0.6, 1.61, 0.1):
        for re in (0.15, 0.3, 0.55, 0.85):
            basis = np.stack([np.exp(-r / scale), np.exp(-3.672 * np.sqrt(r / re))], 1)
            coeff, err = nnls(basis * r[:, None], profile * r)
            if err < best:
                best = err
                disc, bulge = (r @ basis) * coeff
                bt = bulge / max(1e-10, bulge + disc)
                rd = scale

    def harmonics(a):
        lo, hi = np.percentile(a, [5, 95], axis=1)
        a = np.clip(a, lo[:, None], hi[:, None])
        return np.fft.rfft(a, axis=1)[:, 1:7] / np.maximum(a.sum(1), 1e-8)[:, None]

    inner = harmonics(a[(r > 0.45) & (r < 1.55)])[:, 1]
    bar = np.mean(inner)
    # Length is independent of contrast. Estimate the end of the
    # phase-coherent run along the major axis of the inner m=2 mode.
    projection = (inner * np.exp(-1j * np.angle(bar))).real
    radii = r[(r > 0.45) & (r < 1.55)]
    coherent = radii[projection > max(0.06, 0.5 * abs(bar))]
    extent = 0.55 * (coherent[-1] + 0.13) if len(coherent) else 0.42
    log_r = np.linspace(np.log(1.35), np.log(3.4), 80)
    modes = harmonics(polar(np.exp(log_r)))
    pitches = np.r_[np.arange(-38, -6), np.arange(7, 39)]
    phase = (
        log_r[:, None, None] * np.arange(1, 7) / np.tan(np.radians(pitches[:, None]))
    )
    power = abs(np.mean(modes[:, None, :] * np.exp(1j * phase), axis=0))
    k, m = np.unravel_index(power.argmax(), power.shape)
    return dict(
        bar=abs(bar),
        extent=extent,
        asymmetry=np.median(abs(modes[:, 0])),
        angle=-np.degrees(np.angle(bar)) / 2,
        arms=int(m + 1),
        pitch=int(pitches[k]),
        strength=power[k, m],
        bt=bt,
        rd=rd,
    )


def votes(j, question):
    gz = j.get("gz", {})
    keys = sorted(
        k for k in gz if k.startswith(question + "_") and k.endswith("_fraction")
    )
    if (
        sum(gz[k] for k in gz if k.startswith(question + "_") and k.endswith("_count"))
        < 10
    ):
        return None
    return np.array([gz[k] for k in keys])


def reference(d, i, j):
    a = np.load(d / f"ref{i}.npy")
    assert digest(a) == j["sha256"]
    return a


def condition(j, obs):
    """Resolve votes conditional on reaching each question, with photometric fallbacks."""
    t = j["morphology"]
    s4 = j.get("s4g")
    early = t.startswith("E") and "S0" not in t
    lens = "S0" in t
    irr = t in ("I", "IB")
    p = j["params"].copy()
    bt = float(np.clip(obs["bt"], 0.02, 0.48))
    bulge = votes(j, "t05")
    if bulge is not None:
        bt = 0.8 * bt + 0.2 * (bulge @ [0.01, 0.09, 0.26, 0.52])
    if s4:
        bt = s4.get("B", 0)
    if early:
        return dict(j, preset="elliptical", bulgeLight=0.95)
    scale = np.clip(obs["rd"], 0.79, 1.23)
    if s4 and "scale" in s4:
        scale = s4["scale"] * j["kpc_px"] / (0.55 * j["scale"] * p["kpcPerUnit"])
    p["kpcPerUnit"] *= scale
    if irr:
        return dict(
            j,
            preset="dwarf_irr",
            bulgeLight=bt,
            params=dict(p, arms=0, bar=0, irregularMode=0.85),
        )
    if lens:
        bt = np.clip(obs["bt"], 0.22, 0.68)
    bar_votes = votes(j, "t03")
    incidence = bar_votes[0] if bar_votes is not None else float("SB" in t)
    # Incidence is not bar torque. Require a coherent inner quadrupole.
    bar = np.clip((obs["bar"] - 0.045) * 2.9, 0, 0.87) * np.clip(
        (incidence - 0.2) * 1.65, 0, 1
    )
    # High-consensus bars can be diluted by the central spheroid.
    if bar_votes is not None:
        confidence = np.clip((incidence - 0.5) / 0.5, 0, 1)
        support = np.clip(obs["bar"] / 0.12, 0, 1)
        bar = max(bar, 0.60 * confidence * support)
    if s4:
        bar = min(0.95, 4 * s4.get("BAR", 0))
    number = votes(j, "t11")
    winding = votes(j, "t10")
    spiral = votes(j, "t04")
    uncertain = number is not None and number.argmax() == 5
    arms = obs["arms"]
    if number is not None:
        arms = int(number.argmax() + 1) if not uncertain else max(3, arms)
    elif obs["strength"] < 0.06:
        arms = 4
    pitch = abs(obs["pitch"])
    if winding is not None:
        pitch = winding @ [11, 20, 32]
    elif pitch >= 36:
        pitch = 16 if "a" in t else 22
    activity = spiral[0] if spiral is not None else 0.68
    if lens or activity < 0.28:
        arms = 0
    flocc = 0.7 if uncertain else (0.18 if number is None else 0.14 + 0.48 * number[-1])
    # Tight winding can obscure the count even with clear ridges.
    if uncertain and winding is not None:
        flocc -= 0.48 * winding[0]
    if arms and not s4:
        # Compact light includes the inner disc and the stellar bar.
        bt = max(0.012, bt - 0.055 * activity - 0.06 * bar)
    if arms == 0:
        flocc = 0
    # In strong bars the inner m=2 plateau biases a single global
    # log-polar slope open. Cap pitch without winding votes and allow
    # the two streams to diverge in a lopsided disc.
    trapped = np.clip((bar - 0.6) / 0.3, 0, 1)
    if trapped:
        p["lopsidedM1"] = trapped * min(0.32, 1.5 * obs["asymmetry"])
        if winding is None:
            pitch = min(24, pitch)
    p.update(
        arms=arms,
        pitchDeg=pitch,
        winding=int(np.sign(obs["pitch"])),
        armStrength=0.53 + 0.43 * activity if arms else 0,
        flocc=flocc,
        vary=0.22 + 0.35 * flocc + 0.4 * trapped,
        armWidth=0.18 + 0.17 * flocc,
        bar=bar,
        barAngleDeg=obs["angle"] - 18,
        barLen=max(0.42 + 0.82 * bar, obs.get("extent", 0.42)) if bar else 0.42,
        ring=0,
        bpPseudobulge=0.46 * bar,
        bulgeSize=0.09 + 0.36 * bt,
        sersicN=1.35 + 2.9 * bt,
        knots=0.18 + 0.59 * activity if arms else 0.06,
        dust=0.35 + 0.34 * activity if arms else 0.13,
    )
    return dict(j, preset="quenched_s0" if lens else "spiral", params=p, bulgeLight=bt)


if __name__ == "__main__":
    d = Path(sys.argv[1])
    jobs = json.load(open(d / "before/jobs.json"))
    out = [condition(j, measure(reference(d, i, j)[1], j)) for i, j in enumerate(jobs)]
    (d / "after/jobs.json").write_text(json.dumps(out, allow_nan=False))
