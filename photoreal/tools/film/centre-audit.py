"""Centre-referenced 800T control. Arguments: audit.json, real_q.json,
scan directory, SPD directory, empty output directory, optional common EV or bracket.
Default fit uses white points in one frame. Use colours for coloured-source
absorption fits, sweep for developer spread, and stages for glare and LED trials.
"""
import json
import sys
from pathlib import Path
from functools import lru_cache

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.signal import fftconvolve
from halo_source import LUT, STEPS

audit, labels, scans, spds, out = map(Path, sys.argv[1:6])
out.mkdir(exist_ok=True)
data = json.loads(audit.read_text())
cfg = np.array(data["cfg"]).reshape(-1, 4)
paths = data["paths"]
bands = np.array([p["nm"] for p in paths])
# wavelength, speed, path, record, radius. Keep the same absolute
# calibration through all ablations, even with the rear optically black.
raw = np.array([p["rows"] for p in paths])
gain = raw[:, :, :2].sum((2, 4), keepdims=True)
raw /= np.where(gain > 0, gain, 1)
nm = np.arange(360, 901)
ref = nm.astype(float) ** -5 / np.expm1(14387769 / 3200 / nm)


def piece(m, a, b):
    return np.exp(-0.5 * ((nm - m) / np.where(nm < m, a, b)) ** 2)


v = 0.821 * piece(568.8, 46.9, 40.5) + 0.286 * piece(530.9, 16.3, 31.1)
lamps = dict(
    sodium_hps="lica_HPS_2005K",
    traffic_green="lica_LED_traffic_green_501",
    traffic_red="lica_LED_traffic_red_634",
    moon="moon_full_synth_HSRSx62231",
    neon_other="lica_neon_pink_tube",
    fluorescent="cie_FL11",
    other_white_point="lica_LED_street_3969K",
    bulb_tungsten="cie_A",
    tail_light="led_red_AlInGaP_627dom_synth",
    window_warm="cie_A",
    screen_sign="cie_LED_B5",
)


def weights(spd):
    a = []
    for curve in data["vision"]:
        x, y = np.array(curve).T
        s = 10 ** np.interp(nm, x, y, left=-np.inf, right=-np.inf)
        w = spd * s * (ref @ v) / ((spd @ v) * (s @ ref))
        ids = np.flatnonzero((bands >= x[0]) & (bands <= x[-1]))
        t = np.interp(nm, bands[ids], np.arange(len(ids)))
        row = np.zeros(len(bands))
        for i, j in enumerate(ids):
            row[j] = w @ np.maximum(0, 1 - abs(t - i))
        a.append(row)
    return np.array(a)


def spectrum(name):
    if name.startswith("test-"):
        return np.exp(-.5 * ((nm-float(name[5:])) / 8.5)**2)
    return np.nan_to_num(
        np.genfromtxt(spds / (name + ".csv"), delimiter=",", skip_header=1)[:, 1]
    ).clip(0)


# Pixel-integrated radial masses. The centred crop spans 3 mm.
y, x = np.mgrid[-125:126, -125:126]
r = np.hypot(x, y) * 0.012
angle = (np.arange(360) + 0.5) * np.pi / 180
u = np.arange(1501)[:, None] / 6
xx, yy = u * np.cos(angle), u * np.sin(angle)


def deposit():
    for a in (np.floor(xx), np.ceil(xx)):
        for b in (np.floor(yy), np.ceil(yy)):
            k = (a + 125 + 251 * (b + 125)).astype(int)
            w = (1 - abs(a - xx)) * (1 - abs(b - yy)) / len(angle)
            w[(abs(a) > 125) | (abs(b) > 125)] = 0
            yield k.clip(0, r.size - 1), w


from scipy.sparse import coo_matrix

tent = sum(
    coo_matrix(
        (w.ravel(), (k.ravel(), np.repeat(np.arange(len(u)), len(angle)))), shape=(r.size, len(u))
    ).tocsr()
    for k, w in deposit()
)
del xx, yy
king = np.diff(
    np.log(
        (1 + (np.arange(-1, 3002, 2).clip(0) / 100) ** 2)
        / (1 + (np.arange(-1, 3002, 2).clip(0) / 1800) ** 2)
    )
)
king *= 0.05 / king.sum()
king[0] += 0.95
wing = (tent @ king).reshape(r.shape)


def conv(a, b):
    return fftconvolve(a, b, mode="same", axes=(-2, -1))


@lru_cache(3)
def kernel(name, continuum=False):
    w = weights(spectrum(name))
    if continuum:
        w = weights(ref) * w.sum(1)[:, None]
    rows = np.einsum("cb,bspcr->spcr", w, raw)
    return (tent @ rows.reshape(-1, len(u)).T).T.reshape(3, 3, 3, *r.shape)


def source(row, threshold=245):
    with Image.open(scans / row["file"]) as im:
        im = im.convert("RGB")
        im.thumbnail((3000, 3000))
        a, b = row["centre"]
        h = 1.506 / row["px_mm"]
        patch = im.crop((a - round(h), b - round(h), a + round(h) + 1, b + round(h) + 1))
    # Label at native resolution, before interpolation.
    z, n = nd.label(np.asarray(patch).max(2) >= threshold)
    ids = np.arange(1, n + 1)
    k = min(ids, key=lambda j: np.hypot(*(np.array(nd.center_of_mass(z == j)) - len(z) // 2)))
    shape = Image.fromarray((z == k).astype("float32")).resize(r.shape, Image.Resampling.BILINEAR)
    return np.asarray(patch.resize(r.shape, Image.Resampling.LANCZOS)), np.asarray(shape)


def optical(mask, name, continuum=False, glare=True):
    # Local shift-invariant on-axis approximation. The lens acts before film.
    sigma = (
        np.sqrt(
            (0.874 * np.array([0.64, 0.55, 0.46])) ** 2
            + (cfg[6, :3] / 8) ** 2
            + (cfg[7, 3] * (cfg[3, 0] / 2) ** 3) ** 2
            + (187.39 / cfg[7, :3]) ** 2
        )
        / 12
    )
    a = conv(mask, wing) if glare else mask
    lens = np.array(
        [0.788 * nd.gaussian_filter(a, s) + 0.212 * nd.gaussian_filter(a, 3.0333 * s) for s in sigma]
    )
    return conv(kernel(name, continuum), lens[None, None]).clip(0)


def curve(t):
    return np.stack([np.interp(t[..., i], np.arange(257), cfg[16:273, i]) for i in range(3)], -1)


def develop(h, frac, chem, spread=75):
    t = np.clip(32 * (np.log10(h.clip(1e-12)) + 5), 0, 256)
    if chem:
        if spread:
            r = max(1, round(spread / 12))
            d = max(1, round(spread / (12 * np.sqrt(2))))
            density = curve(t[0])
            offsets = [(r, 0), (0, r), (d, d), (d, -d)]
            near = sum(np.roll(density, (i*k, j*k), (0, 1))
                       for i, j in offsets for k in (-1, 1)) / 8
            t += (32 * 0.04 * min(1, spread / 12) * frac[..., None]
                  * (density - near) / cfg[1003, :3])
            t = t.clip(0, 256)
        d = curve(t[0])
        for k in range(3):
            own = curve(np.repeat(t[0, ..., k, None], 3, -1))
            t[..., k] += 32 * ((own - d) * cfg[1000 + k, :3]).sum(-1) / cfg[1003, k]
    f, m, l = curve(t)
    a, b = cfg[16, :3], cfg[272, :3]

    def split(d, i):
        return 0.1 * np.logaddexp(0, 10 * (d - a - i * (b - a) / 3))

    return f + split(m, 1) - split(f, 1) + split(l, 2) - split(m, 2)


def scan(d, reader, grain=False, flare=.003):
    base = cfg[11, :3]
    rng = np.random.default_rng(714)
    if grain:
        radius = int(cfg[787, 0])
        t = np.arange(-radius, radius + 1) ** 2
        j = t[:, None] + t
        noise = nd.convolve(
            rng.normal(size=d.shape), np.where(j <= radius**2, cfg[788 + j, 0], 0)[..., None]
        )
        rms = np.stack(
            [np.interp(d[..., i] * 64, np.arange(257), cfg[530:787, i]) for i in range(3)], -1
        )
        d = d + noise * rms
    if not reader:
        return 1 / (1 + 4.555556 * np.exp(-6.447238 * (d - base - 0.59)))
    signal = np.zeros_like(d)
    for basis, sensor in zip(cfg[273:304], cfg[304:335]):
        signal += sensor[:3] * 10 ** (-basis[3] - ((d - base) * basis[:3]).sum(-1, keepdims=True))
    if flare:
        signal += flare * (nd.gaussian_filter(signal, (450/12, 450/12, 0)) - signal)
    if grain:
        signal += rng.normal(size=d.shape) * np.sqrt(signal * 1e5 + 900) / 1e5

    def positive(net):
        rel = net - cfg[1004, :3]
        mix = rel.mean(-1, keepdims=True)
        return 1 / (1 + 4.555556 * np.exp(-6.447238 * (mix + cfg[787, 2] * (rel - mix))))

    rgb = positive(np.log10(cfg[335, :3] / signal.clip(1e-5)))
    black = positive(np.zeros(3))
    return ((rgb - black) / (1 - black) * (1 - black.mean()) + black.mean()).clip(0, 1)


def render(psf, ev, stage, grain=False, spread=75, flare=.003):
    direct, back, plate = psf.transpose(1, 0, 3, 4, 2)
    ret = [0 * back, back - plate, back, back, back][stage]
    h = (direct + ret) * (0.65 * 12.5 / 800) * 2**ev + 0.0004
    frac = ret[0, ..., 0] / (direct[0, ..., 0] + ret[0, ..., 0]).clip(1e-10)
    return scan(develop(h, frac, stage >= 3, spread), stage == 4, grain, flare)


edges = np.array([0, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0])


def profile(lin):
    bg = np.median(lin[(r > 1.2) & (r < 1.45)], axis=0)
    return np.array([lin[(r >= a) & (r < b)].mean(0) - bg for a, b in zip(edges, edges[1:])])


def fit():
    errors = []
    for row in real:
        if "55636574371" not in row["file"]:
            continue
        rgb, mask = source(row)
        psf = optical(mask, lamps[row["type"]])
        target = profile(LUT[rgb])

        # Only the inner 0.6 mm enters the fit. Include the simulated
        # clipping footprint as an independent count of saturated pixels.
        def loss(ev):
            core = render(psf[..., 70:181, 70:181], ev, 4)
            flat = np.broadcast_to(np.median(core[0], 0), rgb.shape).copy()
            flat[70:181, 70:181] = core
            size = (encode(core).max(2) >= 245).sum()
            return abs(profile(flat) - target)[:11].mean() + 0.02 * abs(
                np.log((1 + size) / (1 + mask.sum()))
            )

        errors.append([loss(ev) for ev in range(2, 10)])
    print(data["fit"], np.mean(errors, 0), flush=True)


real = list(
    {
        (a["file"].replace("_", "-"), *a["centre"]): dict(a, file=a["file"].replace("_", "-"))
        for a in json.loads(labels.read_text())
    }.values()
)


def encode(rgb):
    return np.rint(
        255 * np.where(rgb <= 0.0031308, 12.92 * rgb, 1.055 * rgb ** (1 / 2.4) - 0.055)
    ).astype(np.uint8)


def sample_image(rgb):
    lin = LUT[rgb]
    z, n = nd.label(rgb.max(2) >= 245)
    k = z[125, 125]
    if not k and n:
        k = z.flat[np.argmin(np.where(z, r, np.inf))]
    core = (z == k) & bool(k)
    d = nd.distance_transform_edt(~core) * 0.012
    bg = np.median(lin[(r > 1.2) & (r < 1.45)], axis=0)

    def avg(mask):
        return lin[mask].mean(0) if mask.any() else np.full(3, np.nan)

    def edge(a, b):
        return avg((d > a) & (d <= b)) - bg

    return dict(
        centre=profile(lin).tolist(),
        bg=bg.tolist(),
        area=int(core.sum()),
        edge=[edge(a, b).tolist() for a, b in zip(np.r_[0, STEPS], STEPS)],
        ring=[edge(a, b).tolist() for a, b in [(0.075, 0.125), (0.2, 0.3), (0.42, 0.58)]],
    )


def compare(ev):
    for i, row in enumerate(real):
        dest = out / f"{i}.json"
        rgb, mask = source(row)
        name = lamps[row["type"]]
        psf = optical(mask, name)
        rec = {"real": sample_image(rgb)}
        for j, stage in enumerate(["direct", "base", "plate", "chem", "scan"]):
            image = encode(render(psf, ev, j))
            rec[stage] = sample_image(image)
        noisy = encode(render(psf, ev, 4, True))
        rec["grain"] = sample_image(noisy)
        rec["compressed"] = sample_image(encode(render(optical(mask, name, True), ev, 4)))
        pair = Image.fromarray(np.concatenate([rgb[:250, :250], noisy[:250, :250]], axis=1))
        pair.save(out / f"{i}.png")
        dest.write_text(json.dumps(rec))
        print(i, row["type"], rec["real"]["area"], rec["grain"]["area"], flush=True)


def bracket():
    for i in [9, 12, 2, 14, 37, 27, 0, 10]:
        row = real[i]
        rgb, mask = source(row)
        for name in [lamps[row["type"]]] + (
            ["lica_LED_green_520_pharmacy", "led_cyan_InGaN_505dom_synth"] if i == 9 else []
        ):
            psf = optical(mask, name)
            for ev in [3, 6, 8, 10, 12, 14]:
                image = encode(render(psf, ev, 4, True))
                key = f"{i}-{name}-{ev}"
                (out / (key + ".json")).write_text(json.dumps(sample_image(image)))
                Image.fromarray(np.concatenate([rgb[:250, :250], image[:250, :250]], axis=1)).save(
                    out / (key + ".png")
                )
            print(i, name, flush=True)


def sweep():
    # Four coloured sources in three frames. Clipped contours proxy emitter silhouettes.
    # Hold the common exposure grid and masks fixed between candidates.
    losses = []
    for i in [1, 9, 12, 37]:
        row = real[i]
        rgb, mask = source(row)
        psf = optical(mask, lamps[row["type"]])
        target = profile(LUT[rgb])
        errors = []
        for spread in [0, 10, 25, 40, 50, 75, 100]:
            image = render(psf, 8, 4, spread=spread)
            errors.append(abs(profile(image)-target)[:12].mean())
        losses.append(errors)
        print(row["type"], errors, flush=True)
    print("Mean", np.mean(losses, 0))


def colours():
    losses = []
    for i in [1, 9, 12, 37]:
        row = real[i]
        rgb, mask = source(row)
        psf = optical(mask, lamps[row["type"]])
        target = profile(LUT[rgb])
        losses.append([abs(profile(render(psf, ev, 4))-target)[:12].mean()
                       for ev in [6, 8, 10]])
    print(data["fit"], np.mean(losses, 0), np.mean(losses))


def stages():
    # Avoid changing the clipping mask between ablations. Measure from
    # the physical centre of the same 150 µm diameter disc throughout.
    mask = np.array(r <= .075, float)
    for name in ["cie_A", "lica_LED_traffic_green_501", "lica_LED_green_520_pharmacy", "test-535", "test-540"]:
        for glare, flare in [(False, 0), (True, 0), (True, .003)]:
            psf = optical(mask, name, glare=glare)
            for ev in [7, 10, 13, 16]:
                z = render(psf, ev, 4, flare=flare)
                excess = profile(z)
                print(name, glare, flare, ev, "RGB", encode(z)[125, 125],
                      "Y", np.round(excess[[8, 11]] @ [.2126, .7152, .0722], 6),
                      "codes", encode(z)[125, [133, 140, 150, 165]].tolist(), flush=True)


def discs(wing_mass=king, share=.05):
    # Fast on-axis calibration proxy. Exact circular overlap of a radial
    # mass with a uniform disc. Approximate the lens core on a 12 µm grid
    # and sample a single noiseless radial section. Use halo.py on the
    # full GPU images for the reported results.
    assert data["fNumber"] == 4
    targets = json.loads(Path(__file__).with_name("measurements.json").read_text())
    wanted = np.array(targets["_halation"]["ref-800t"]["Yrel_by_r"])[:10, 1]
    sizes = [(a, ev) for ev in [7, 10, 13] for a in [.0125, .075, .15, .30]
             if ev < 13 or a <= .075]
    dr = np.arange(120) * .012
    x = np.maximum(dr[:, None], 1e-9)
    y = np.maximum(np.arange(1501) * .002, 1e-9)
    area = np.array([np.arccos(((x*x+y*y-a*a)/(2*x*y)).clip(-1, 1))/np.pi
                     for a, _ in sizes])
    gains = np.array([2**ev for _, ev in sizes])[:, None, None] * .65 * 12.5 / 800
    sigma = np.sqrt((.437*4*np.array([.64, .55, .46]))**2 + (cfg[6, :3]/16)**2
                    + (cfg[7, 3]*(1.8/4)**3)**2 + (187.39/cfg[7, :3])**2) / 12
    k = np.einsum("cb,bspcr->scr", weights(ref), raw[:, :, :2])
    glare = wing_mass.copy()
    glare[0] -= 1-share
    radial = (1-share)*k + glare
    u = (area @ radial.reshape(9, 1501).T).reshape(10, 120, 3, 3).transpose(2, 0, 1, 3)
    p = np.hypot(*np.mgrid[-7:7, -126:126]+.5)
    prof = np.empty_like(u)
    for i in range(3):
        for b in range(3):
            img = np.stack([np.interp(p, np.arange(120), row) for row in u[b, :, :, i]])
            def blur(v):
                return nd.gaussian_filter(img, (0, v, v))[:, 7, 126:246]
            prof[b, :, :, i] = .788*blur(sigma[i]) + .212*blur(3.0333*sigma[i])
    developed = develop(prof*gains+.00016, np.zeros((10, 120)), True, spread=0)
    series = []
    for rgb in scan(developed, True, flare=0):
        sat = np.flatnonzero(encode(rgb).min(-1) >= 245)
        if not len(sat):
            continue
        rs = dr[sat[-1]] + np.array([.012, .037, .062, .087, .125, .175, .25, .35, .50, .70])
        series.append(np.array([np.interp(rs, dr, c) for c in rgb.T]).T-rgb[-1])
    a = np.array(series)
    Y = np.median(a @ [.2126, .7152, .0722], 0)
    gr = np.nanmedian(np.where(a[:, :, 0] > .0001, a[:, :, 1]/a[:, :, 0], np.nan), 0)[[3, 5, 7]]
    score = np.mean(abs(Y-wanted)) + .15*np.nanmean(abs(gr-[.61, .41, .37]))
    print(data["fit"], score, gr, Y, "falloff", Y[7]/Y[9])


if sys.argv[-1] == "discs":
    discs()
elif sys.argv[-1] == "glare":
    x = np.arange(-1, 3002, 2).clip(0)
    for share in [.05, .07, .10, .15]:
        for inner in [100, 400, 700, 1000, 1500]:
            mass = np.diff(np.log((1+(x/inner)**2)/(1+(x/2500)**2)))
            mass *= share/mass.sum()
            mass[0] += 1-share
            print(share, inner, end=" ")
            discs(mass, share)
elif sys.argv[-1] == "colours":
    colours()
elif sys.argv[-1] == "stages":
    stages()
elif sys.argv[-1] == "sweep":
    sweep()
elif sys.argv[-1] == "bracket":
    bracket()
elif len(sys.argv) > 6:
    compare(float(sys.argv[6]))
else:
    fit()
