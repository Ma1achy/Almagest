"""Condition the Legacy replay on observations and score independent image taps."""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter
from scipy.optimize import nnls

from fixtures import digest


def break_fit(r, profile):
    """Continuous broken exponential in log flux, using annular medians."""
    keep = (r >= 1.1) & (profile > 0)
    x, y = r[keep], -np.log(profile[keep])
    if len(x) < 34:
        return None, None
    one = np.polyfit(x, y, 1)
    rss = np.sum((y - np.polyval(one, x)) ** 2)
    best = np.inf
    for b in np.arange(1.8, min(3.21, x[-1] - 0.55), 0.05):
        design = np.stack([np.ones_like(x), x, np.maximum(x - b, 0)], 1)
        coef = np.linalg.lstsq(design, y, rcond=None)[0]
        err = np.sum((y - design @ coef) ** 2)
        if err < best:
            best, radius, change = err, b, coef[2]
    if best >= 0.7 * rss or abs(change) < 0.3:
        return 0.0, None
    return change, radius


def secondary(f, h):
    """Candidate secondary for an already merger-labelled field, in image units."""
    y, x = np.indices(f.shape) - (len(f) - 1) / 2
    r = np.hypot(x, y) / h
    f = gaussian_filter(f.astype(float) - np.median(f), max(1.4, 0.08 * h))
    primary = f[r < 0.35].max()
    mask = (maximum_filter(f, 7) == f) & (r > 0.4) & (r < 2.2) & (f > 0.23 * primary)
    if mask.any():
        idx = np.argmax(f * mask)
        return (x.flat[idx] + 1j * y.flat[idx]) / h, f.flat[idx] / primary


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
    # Also report a less censored length. Follow the contiguous lobe
    # containing the strongest inner aligned signal up to 2.5h. Stop
    # where the PA drifts over 20 degrees or the projection halves.
    aligned = harmonics(a)[:, 1] * np.exp(-1j * np.angle(bar))
    peak = np.where((r > 0.45) & (r < 1.55), aligned.real, -np.inf).argmax()
    run = (aligned.real >= max(0.06, 0.5 * aligned[peak].real)) & (
        abs(np.angle(aligned)) <= np.deg2rad(40)
    )
    end = peak
    while end + 1 < len(r) and r[end + 1] <= 2.5 and run[end + 1]:
        end += 1
    coherent_h = r[end] if run[peak] else None
    # Bar-aligned second moments and on-axis / transverse light.
    # Clip foreground peaks in each annulus before integrating.
    zone = (r >= 0.35) & (r <= extent / 0.55)
    sectors = np.minimum(a[zone], np.percentile(a[zone], 95, axis=1)[:, None])
    axis = np.cos(theta + 0.5 * np.angle(bar)) ** 2
    moment = np.maximum(sectors, 0).T @ (r[zone] ** 3)
    q2 = (moment @ (1 - axis)) / max(moment @ axis, 1e-10)
    major = np.median(sectors[:, axis > 0.9], axis=1)
    minor = np.median(sectors[:, axis < 0.1], axis=1)
    ratio = np.median(major / np.maximum(minor, 1e-10))
    change, radius = break_fit(r, profile)
    # Observed r-band isophote, not a B-band catalogue R25.
    bright = r[profile >= 0.1 * j.get("scale", 1) ** 2]
    log_r = np.linspace(np.log(1.35), np.log(3.4), 80)
    modes = harmonics(polar(np.exp(log_r)))
    pitches = np.r_[np.arange(-38, -6), np.arange(7, 39)]
    phase = (
        log_r[:, None, None] * np.arange(1, 7) / np.tan(np.radians(pitches[:, None]))
    )
    power = abs(np.mean(modes[:, None, :] * np.exp(1j * phase), axis=0))
    k, m = np.unravel_index(power.argmax(), power.shape)
    return dict(
        secondary=secondary(image, h)
        if j.get("id", "").startswith("gz_mergers")
        else None,
        bar=abs(bar),
        extent=extent,
        coherent_h=coherent_h,
        outer_mu=22.5
        - 2.5
        * np.log10(
            max(1e-10, np.median(profile[abs(r - 3) < 0.11])) / j.get("scale", 1) ** 2
        ),
        r25=bright[-1] if len(bright) else None,
        ellipticity=1 - np.sqrt(np.clip(q2, 0, 1)),
        bar_contrast=ratio,
        slope_change=change,
        break_h=radius,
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
        # Reduce the outward scale bias for steep profiles. A measured
        # downbend adds taper, an upbend allows a shallower outskirts.
        delta = obs.get("slope_change") or 0
        # A faint third scale length needs less extrapolation of the
        # aperture luminosity. Temper the correction for sky errors.
        faint = np.tanh(obs.get("outer_mu", 24) - 24)
        scale *= 1.075 - 0.025 * np.tanh(delta) - 0.05 * faint
        p["discBreak"] = float(np.clip(0.76 + 2.25 * delta, -0.38, 2.65))
        if obs.get("break_h"):
            # A steep taper inside 2h can exhaust the cold disc so early
            # that the thick sheet looks like an upbend. Leave at least
            # 1.15h of inner baseline above the 1.1h fit boundary.
            transition = obs["break_h"] - 0.16
            if delta > 0:
                transition = max(2.25, transition)
            p["discBreakRadius"] = float(
                np.clip(transition / scale, 1.65, 3.15)
            )
        activity = votes(j, "t04")
        sf = activity[0] if activity is not None else 0.68
        p["intrinsicLum1e6LsunR"] *= 1.10 + 0.19 * sf - 0.055 * faint
    p["kpcPerUnit"] *= scale
    if obs.get("secondary"):
        pos, ratio = obs["secondary"]
        uv = pos * np.exp(-1j * np.radians(j["pa"]))
        pos = uv.real + 1j * uv.imag / max(0.25, np.cos(np.radians(j["inc"])))
        p.update(
            mergerSep=0.55 * abs(pos) / scale,
            mergerAngleDeg=np.degrees(np.angle(pos)) - 18,
            mergerMassRatio=min(1, np.sqrt(ratio) * 1.5),
        )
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
    # The old m=2 estimate is right censored at 1.55h. Use the contiguous
    # lobe and convert from reference h to the rescaled scene coordinate.
    radius = obs.get("coherent_h")
    extent = (
        0.55 * (radius - 0.08) / scale if radius else obs.get("extent", 0.42) / scale
    )
    if s4:
        bar = min(0.95, 4 * s4.get("BAR", 0))
    elif bar_votes is not None:
        prior = dict(incidence=incidence, a2=obs["bar"], extent=extent)
        bar = incidence
    else:
        bar = incidence * np.clip((obs["bar"] - 0.045) * 4, 0, 0.85)
    if not s4:
        # Axis ratio with the transverse dispersion of the earlier fit: the
        # profile of makers/galaxy/physics/stellar-bar.ts has a dispersion of .35 b.
        p["barWidth"] = float(
            np.clip(
                0.533
                - 0.51 * obs.get("ellipticity", 0.22)
                - 0.034 * (obs.get("bar_contrast", 2) - 1),
                0.21,
                0.51,
            )
        )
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
            # Split moderate discrepancies. For widely separated
            # estimates keep the resolved image slope as the anchor.
            prior_pitch = winding @ [11, 20, 32]
            difference = prior_pitch - pitch
            # A single-sided residual can be an offset disc. Prefer
            # the votes there if image and votes strongly disagree.
            conflict = np.clip((abs(difference) - 8) / 3, 0, 1)
            fallback = 0.93 if obs["arms"] == 1 else 0.12
            weight = 0.55 + conflict * (fallback - 0.55)
            pitch += weight * difference
        if winding is not None:
            # Correct for the extra shear of a high-amplitude bar.
            support = np.clip((obs["bar"] - 0.14) / 0.15, 0, 1)
            pitch *= 1 + (0.08 + 0.28 * support) * incidence**2
        else:
            pitch *= 1 + 0.27 * incidence**2
    elif winding is not None:
        pitch = winding @ [11, 20, 32]
    elif pitch >= 36:
        pitch = 16 if "a" in t else 22
    activity = spiral[0] if spiral is not None else 0.68
    if (lens or activity < 0.28) and winding is None:
        arms = 0
    flocc = 0.7 if uncertain else (0.18 if number is None else 0.14 + 0.48 * number[-1])
    # Tight winding can obscure the count even with clear ridges.
    if uncertain and winding is not None:
        flocc -= 0.48 * winding[0]
    if uncertain and resolved:
        flocc = min(0.42, flocc)
    if winding is not None and not resolved:
        # Preserve a coherent primary ridge for the winding estimate.
        flocc = min(flocc, 0.24)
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
        p["lopsidedM1"] = 0.56 * disturbance
        flocc += disturbance * (0.64 - flocc) * (1 if winding is None else 0.35)
        if winding is None:
            pitch = min(24, pitch)
    p.update(
        arms=arms,
        pitchDeg=pitch,
        winding=int(np.sign(obs["pitch"])),
        armStrength=0.53 + 0.43 * activity if arms else 0,
        flocc=flocc,
        vary=min(
            1,
            0.22 + 0.35 * flocc + 0.4 * trapped + 0.14 * disturbance
            if winding is None
            else 0.19 + 0.3 * flocc + 0.19 * disturbance,
        ),
        armWidth=0.09 + 0.155 * flocc - 0.035 * np.tanh(obs.get("outer_mu", 24) - 24),
        bar=bar,
        barAngleDeg=obs["angle"] - 18,
        barLen=0.25 * (0.42 + 0.82 * bar) + 0.75 * np.clip(extent, 0.3, 1.42)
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
