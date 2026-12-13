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
                effective = re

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
        effective=effective,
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
        return dict(
            j,
            preset="elliptical",
            bulgeLight=0.95,
            params=dict(p, bulgeSize=0.58 + 0.24 * obs["rd"]),
        )
    scale = np.clip(obs["rd"], 0.79, 1.23)
    if s4 and "scale" in s4:
        scale = s4["scale"] * j["kpc_px"] / (0.55 * j["scale"] * p["kpcPerUnit"])
    # The fitted scale comes from the attenuated image. The model has
    # an outer break and the input aperture excludes light beyond R25.
    if not irr and not s4:
        scale *= 1.11
        activity = votes(j, "t04")
        sf = activity[0] if activity is not None else 0.68
        p["intrinsicLum1e6LsunR"] *= 1.12 + 0.24 * sf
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
    # Where votes exist, finish the mass-dependent bar prior in the
    # browser after solving for the stellar mass fraction.
    prior = None
    if s4:
        bar = min(0.95, 4 * s4.get("BAR", 0))
    elif bar_votes is not None:
        prior = dict(
            incidence=incidence, a2=obs["bar"], extent=obs.get("extent", 0.42) / scale
        )
        bar = incidence
    else:
        bar = incidence * np.clip((obs["bar"] - 0.045) * 4, 0, 0.85)
    number = votes(j, "t11")
    winding = votes(j, "t10")
    spiral = votes(j, "t04")
    uncertain = number is not None and number.argmax() == 5
    # A boundary optimum often denotes an oval or a bar rather than
    # resolved winding. Use it for multiplicity only with ambiguous votes.
    resolved = obs["strength"] >= 0.06 and abs(obs["pitch"]) < 38
    arms = obs["arms"]
    if number is not None and not uncertain:
        modal = int(number.argmax() + 1)
        if not resolved or (number.max() >= 0.6 and arms == 1):
            arms = modal
    elif obs["strength"] < 0.045:
        arms = 4
    pitch = abs(obs["pitch"])
    if resolved:
        # The finite launch region of a trapped arm winds faster near
        # the bar tip. Retain a small winding prior on noisy slopes.
        if winding is not None:
            pitch = 0.84 * pitch + 0.16 * (winding @ [11, 20, 32])
        pitch *= 1 + 0.27 * incidence**2
    elif winding is not None:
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
    if uncertain and resolved:
        flocc = min(0.42, flocc)
    if arms and not s4:
        # Compact light includes the inner disc and the stellar bar.
        bt = max(0.022, bt - 0.045 * activity - 0.045 * bar)
    if arms == 0:
        flocc = 0
    # In strong bars the inner m=2 plateau biases a single global
    # log-polar slope open. Cap pitch without winding votes and allow
    # the two streams to diverge in a lopsided disc.
    trapped = np.clip((bar - 0.6) / 0.3, 0, 1)
    disturbance = trapped * min(1, 12 * obs.get("asymmetry", 0)) if arms else 0
    if trapped:
        p["lopsidedM1"] = 0.38 * disturbance
        flocc += disturbance * (0.64 - flocc)
        if winding is None:
            pitch = min(24, pitch)
    p.update(
        arms=arms,
        pitchDeg=pitch,
        winding=int(np.sign(obs["pitch"])),
        armStrength=0.53 + 0.43 * activity if arms else 0,
        flocc=flocc,
        vary=min(1, 0.22 + 0.35 * flocc + 0.4 * trapped + 0.14 * disturbance),
        armWidth=0.11 + 0.17 * flocc,
        bar=bar,
        barAngleDeg=obs["angle"] - 18,
        barLen=max(0.42 + 0.82 * bar - 0.07 * disturbance, obs.get("extent", 0.42))
        if bar
        else 0.42,
        ring=0,
        bpPseudobulge=0.46 * bar,
        bulgeSize=0.06 + 0.19 * obs.get("effective", 0.3) / scale,
        sersicN=1.35 + 2.9 * bt,
        knots=0.18 + 0.59 * activity if arms else 0.06,
        dust=0.35 + 0.34 * activity if arms else 0.13,
    )
    if prior:
        for key in ("bar", "barLen", "bpPseudobulge"):
            del p[key]
    return dict(
        j,
        barPrior=prior,
        preset="quenched_s0" if lens else "spiral",
        params=p,
        bulgeLight=bt,
    )


if __name__ == "__main__":
    d = Path(sys.argv[1])
    jobs = json.load(open(d / "jobs.json"))
    out = [condition(j, measure(reference(d, i, j)[1], j)) for i, j in enumerate(jobs)]
    (d / "after/jobs.json").write_text(json.dumps(out, allow_nan=False))
