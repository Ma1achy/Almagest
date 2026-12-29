"""Layered scenes that are no galaxy, from a seed: random dust and light in space, with the exact answer.

A scene is a set of random 3-D fields, stored as textures on depth keys that each slide and grow as a camera
passes. Dust is one or two materials with their own band opacities; light is any mix of a smooth sea of sources,
glowing filaments, light scattered by the dust and dust that glows with its own temperature. The clip imitates
the live march: one ray a texel, one sample in each depth step, placed by the renderer's blue-noise ranks and R3
sequence, four depth layers, tiles that look at slow layers only every few frames. The exact answer sums the
same fields over steps 8 times shorter and 2 x 2 rays a texel.

Conditions are drawn, not left to chance: `clip(seed, want=...)` fixes one of WANT, else it is drawn evenly.
"""
from __future__ import annotations
import base64
import re
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

SRC = Path(__file__).resolve().parents[2] / "src" / "photometric"
EDGES = (0.1, 0.35, 1.2)
STEPS, FINE = 7, 8           # live steps in a layer, exact ones in each of those
R3 = (0.8191725134, 0.6710436067, 0.5497004779)
WANT = ("clear", "partly", "thick", "opaque", "light in front", "light inside", "light behind", "hot and cold", "two materials", "scattered", "line")
SPEEDS = ((0, 0), (.02, .2), (.2, 1), (1, 4), (4, 12))


def _ranks() -> np.ndarray:
    s = (SRC / "generated" / "blue-noise.ts").read_text()
    b = np.frombuffer(base64.b64decode("".join(re.findall(r"'([A-Za-z0-9+/=]+)'", s.split("BLUE_NOISE_RANKS =")[1]))), np.uint8)
    a = b.view("<u2").reshape(64, 64)
    return np.stack([np.roll(a, (-y, -x), (0, 1)) for x, y in ((0, 0), (23, 41), (47, 13))], -1)


RANKS = None


def _noise(g, n, m, slope, cut):
    """m random periodic n x n fields with a power-law spectrum, unit variance."""
    f = torch.fft.fftfreq(n)[:, None] ** 2 + torch.fft.rfftfreq(n)[None] ** 2
    w = torch.where(f > 0, f.clamp(min=1e-9) ** (-slope / 4), 0) * torch.exp(-f / cut ** 2)
    x = torch.fft.irfft2(torch.fft.rfft2(torch.randn(m, n, n, generator=g)) * w, s=(n, n))
    return (x - x.mean((1, 2), keepdim=True)) / x.std((1, 2), keepdim=True).clamp(min=1e-9)


def clip(seed: int, size: int = 64, frames: int | None = None, want: str | None = None) -> dict:
    """One clip in the layout of dataset.py (torch tensors)."""
    global RANKS
    if RANKS is None:
        RANKS = torch.from_numpy((_ranks().astype(np.float32) + 0.5) / 4096)
    r = np.random.default_rng([seed, 77])
    g = torch.Generator().manual_seed(int(r.integers(1 << 60)))
    want = want or WANT[int(r.integers(len(WANT)))]
    lg = lambda a, b: float(np.exp(r.uniform(np.log(a), np.log(b))))
    A = 2 if want == "two materials" or r.random() < .2 else 1
    # Depth: seven live steps in each layer, evenly in the logarithm.
    ends = np.array([lg(.012, .05), *EDGES, lg(3, 12)])
    z = np.concatenate([np.exp(np.linspace(np.log(a), np.log(b), STEPS * FINE, endpoint=False) + np.log(b / a) / STEPS / FINE / 2) for a, b in zip(ends[:-1], ends[1:])])
    S = len(z)
    N, keys = 128, int(lg(14, 110))                        # many keys: dust thinner than a live step, which is what makes it noisy
    at = np.linspace(0, keys - 1.001, S) * 1.0
    # Dust: log-normal, from smooth sheets to thin filaments; its mass is spread unevenly over the layers.
    slope, cut = r.uniform(2.2, 4.2), lg(.04, .4)
    sharp = r.uniform(.3, 1.9)
    base = _noise(g, N, keys, slope, cut)
    if r.random() < .5:                                   # filaments: ridges of the field
        base = 1.2 - 2.2 * base.abs()
    dust = torch.exp(sharp * base - .5 * sharp ** 2)
    clump = r.uniform(0, 1.8)                              # and it lies in a few sheets, not evenly in depth
    where = lambda: torch.from_numpy(np.exp(clump * r.normal(size=(keys, 1, 1)) - .5 * clump ** 2)).float()
    mats = [dust * where()]
    if A == 2:
        other = _noise(g, N, keys, r.uniform(2.2, 4), lg(.04, .4))
        mix = r.uniform(0, .7)
        mats.append(torch.exp(sharp * (mix * base + (1 - mix) * other) - .5 * sharp ** 2) * where())
    layers = torch.from_numpy(r.dirichlet([.6] * 4, A)).float()     # [A,4] share of each layer's column
    if want in ("hot and cold", "light in front", "light behind", "light inside"):
        layers = .15 + .4 * layers
    # Opacities, and a column that brings the band opacity to what is wanted.
    k = np.where(r.random((3, A)) < .15, 0, np.exp(r.uniform(np.log(.01), np.log(10), (3, A))))
    if r.random() < .3:                                    # one material, neighbouring bands
        k = np.exp(r.uniform(np.log(.1), np.log(3), (1, A))) * np.array([[.75], [1], [1.4]])
    if A == 2 and want == "two materials":                 # opposite slopes: each blocks what the other lets through
        k[:, 0], k[:, 1] = np.array([.1, .7, 4]) * lg(.3, 2), np.array([4, .7, .1]) * lg(.3, 2)
    if k.max() < .01:
        k[int(r.integers(3)), 0] = lg(.1, 5)
    deep = {"clear": (.005, .08), "partly": (.15, .8), "thick": (1.2, 3.5), "opaque": (5, 25)}.get(want, (.7, 5) if want != "scattered" else (.2, 2))
    column = lg(*deep) / float(k.max())
    dens = torch.stack(mats, 0) * column                  # [A,keys,N,N]
    # Light: [B, keys, N, N] fields, their colours and their strength in each layer.
    gain, hue, field, bound = [], [], [], []
    def add(f, colour, weights, per=None):
        field.append(f); hue.append(np.broadcast_to(np.asarray(colour, float), (4, 3))); gain.append(weights); bound.append(per)
    rgb = lambda s=.5: np.exp(r.normal(0, s, 3))
    behind = {"light behind": [.02, .05, .2, 1], "light in front": [1, .5, .05, .02]}.get(want)
    pick = lambda *names: want in names
    glow_only = pick("light inside", "hot and cold")
    if not glow_only and (pick("light behind", "light in front", "clear") or r.random() < .75):
        add(torch.exp(.35 * _noise(g, N, keys, 4, .03)), rgb(), np.array(behind or r.dirichlet([1] * 4)))
    if pick("line") or (not glow_only and r.random() < .3):  # thin glowing gas, some of it on the dust's edges
        e = r.uniform(0, .8) * base + _noise(g, N, keys, r.uniform(2.2, 3.4), lg(.08, .4))
        c = rgb(.3); c[int(r.integers(3))] *= lg(3, 30)
        add(torch.exp(1.3 * (1.2 - 2 * e.abs())) * where(), c, r.dirichlet([.7] * 4) * lg(.3, 3))
    if pick("scattered") or (not glow_only and r.random() < .4):
        add(torch.exp(.5 * _noise(g, N, keys, 4, .05)), rgb(.4), np.ones(4) * lg(.2, 2), int(r.integers(A)))
    if glow_only or r.random() < .25 or not field:            # dust glow: a temperature for each layer and material
        for m in range(A):
            warm = r.uniform(-1.6, 1.6, 4) if want == "hot and cold" or r.random() < .5 else np.full(4, r.uniform(-1, 1))
            add(torch.exp(.3 * _noise(g, N, keys, 4, .04)), np.exp(warm[:, None] * np.array([-1, 0, 1])), np.exp(.8 * warm), m)
    # Camera: last frame at rest in the textures' own frame.
    speed = SPEEDS[int(r.integers(len(SPEEDS)))]
    v = lg(*speed) if speed[1] else 0.0
    way = r.uniform(0, 2 * np.pi)
    kind = "still" if not v else ("sideways", "turning", "ahead", "stopping")[int(r.integers(4))]
    frames = frames or (34 if v else 100)                   # a still view needs longer to fill its history
    move = np.array([np.cos(way), np.sin(way)])
    t = np.arange(1 - frames, 1, dtype=float)
    if kind == "stopping":
        t = np.minimum(t + int(r.integers(2, 10)), 0) if r.random() < .8 else -np.abs(t + 8)
    z0 = lg(.1, 1)                                         # the depth that moves at speed v
    mid = (size - 1) / 2
    def place(i, depth):
        """Scale and shift from texel to the still frame's texel, for content at a depth."""
        q = t[i]
        if kind == "ahead":
            return 1 + v * q / (size / 2) * np.minimum(z0 / depth, 6), np.zeros((len(depth), 2))
        near = np.ones(len(depth)) if kind == "turning" else np.minimum(z0 / depth, 6)
        return np.ones(len(depth)), move[None] * v * q * near[:, None]
    zoom = np.exp(r.normal(0, .4, keys))[at.round().astype(int)]
    zoom = np.ones(S) * zoom.mean()                        # texture texels a screen texel
    fields = torch.cat([dens, torch.stack(field, 0)], 0)   # [A+B,keys,N,N]
    M = fields.shape[0]
    grid = torch.stack(torch.meshgrid(torch.arange(size), torch.arange(size), indexing="ij")[::-1], -1).float()   # x, y
    width = np.log(np.repeat(ends[1:] / ends[:-1], STEPS)) / STEPS     # a live step in ln z
    layer_of = np.repeat(np.arange(4), STEPS)
    flat = fields.reshape(M, keys, -1)

    def look(i, where, frac):
        """Fields [M,H,W] at depth index `where` [H,W] and pixel offset `frac` [H,W,2] - 1/2."""
        zq = np.interp(np.arange(S + 1), np.arange(S), z)
        s, d = place(i, z)
        w = where.long().clamp(0, S - 1)
        sc, sh = torch.from_numpy(s).float()[w], torch.from_numpy(d).float()[w]
        p = (((grid + frac - .5) - mid) * sc[..., None] + mid + sh) * torch.from_numpy(zoom).float()[w][..., None]
        key = torch.from_numpy(at).float()[w]
        k0 = key.floor().long().clamp(0, keys - 2)
        b = p.floor()
        f = p - b
        x0, y0 = b[..., 0].long(), b[..., 1].long()
        out = 0
        for dk in (0, 1):
            wk = (key - k0) if dk else 1 - (key - k0)
            for dy in (0, 1):
                for dx in (0, 1):
                    q = ((y0 + dy) % N) * N + (x0 + dx) % N + (k0 + dk) * N * N
                    out = out + flat.reshape(M, -1)[:, q] * (wk * (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]))[None]
        return out

    K = torch.from_numpy(k).float()                        # [C,A]
    G = torch.tensor(np.stack([h * w[:, None] for h, w in zip(hue, gain)]), dtype=torch.float32)   # [B,4,C]

    def ray(samples):
        """Column and light of each layer from (step's layer, its share of the layer, fields) front to back."""
        tau = torch.zeros(size, size, 4, A)
        light = torch.zeros(size, size, 4, 3)
        front = torch.zeros(size, size, 4, 3)
        for l, share, x in samples:
            dt = (x[:A] * (layers[:, l, None, None] * share)).permute(1, 2, 0)        # [H,W,A]
            dx = dt @ K.T
            e = 0
            for b, m in enumerate(bound):
                amount = x[A + b] * (share if m is None else 0) if m is None else x[A + b] * dt[..., m]
                e = e + amount[..., None] * G[b, l]
            light[..., l, :] += e * torch.exp(-front[..., l, :]) * _phi(dx)
            front[..., l, :] += dx
            tau[..., l, :] += dt
        return tau, light / _phi(front).clamp(min=1e-30), front

    taus, cs, zs, sps = [], [], [], []
    frame0 = int(r.integers(4096))
    g0 = r.integers(64, size=2)
    rank = RANKS[(torch.arange(size) + int(g0[1])) % 64][:, (torch.arange(size) + int(g0[0])) % 64]
    for i in range(frames):
        jit = (torch.tensor([(.5 + ((frame0 + i) % 4096) * a) % 1 for a in R3]) + rank) % 1
        out = [(layer_of[n], 1 / STEPS, look(i, (n + jit[..., 0]) * FINE, jit[..., 1:])) for n in range(4 * STEPS)]
        tau, c, _ = ray(out)
        w = torch.stack([(x[:A] * layers[:, l, None, None]).sum(0) for l, _, x in out], 0) + 1e-9
        zz = torch.tensor(np.exp(np.log(np.repeat(ends[:-1], STEPS)) + (np.tile(np.arange(STEPS), 4) + .5) * width), dtype=torch.float32)[:, None, None]
        m, s = [], []
        for l in range(4):
            q = slice(l * STEPS, (l + 1) * STEPS)
            W = F.avg_pool2d(w[q][None], 8)[0]
            u = F.avg_pool2d((w[q] * zz[q])[None], 8)[0].sum(0) / W.sum(0)
            m.append(u); s.append((F.avg_pool2d((w[q] * zz[q] ** 2)[None], 8)[0].sum(0) / W.sum(0) - u * u).clamp(min=0).sqrt())
        up = lambda a: F.interpolate(torch.stack(a)[None], size=(size, size), mode="bilinear", align_corners=False)[0].permute(1, 2, 0)
        taus.append(tau); cs.append(c); zs.append(up(m)); sps.append(up(s))
    # Where each layer's content sat one frame earlier, and how far its front and back slide apart.
    def back(i, depth):
        def coef(j):
            q = depth.reshape(-1).numpy()
            s, d = place(j, q)
            return torch.from_numpy(s).float().reshape(depth.shape)[..., None], torch.from_numpy(d).float().reshape(*depth.shape, 2)
        (s1, d1), (s0, d0) = coef(i), coef(i - 1)
        return ((grid[:, :, None] - mid) * s1 + d1 - d0) / s0 + mid
    a = torch.full((frames, size, size, 4, 2), -1e6)
    shear = torch.zeros(frames, size, size, 4)
    seen = torch.ones(frames, size, size, 4, dtype=torch.bool)
    mids = np.sqrt(ends[1:] * ends[:-1])
    yy, xx = torch.meshgrid(torch.arange(size), torch.arange(size), indexing="ij")
    for i in range(1, frames):
        a[i] = back(i, zs[i])
        shear[i] = (back(i, zs[i] + sps[i].clamp(min=1e-6)) - a[i]).norm(dim=-1)
        slide = [abs((back(i, torch.full((size, size, 1), float(ends[l]))) - back(i, torch.full((size, size, 1), float(ends[l + 1])))).norm(dim=-1)).max().item() for l in range(4)]
        for l in range(3)[::-1]:
            slide[l] = max(slide[l], slide[l + 1])
        for l in range(4):                                  # the live rule: look again before 8 texels of slide, or 8 frames
            every = int(2 ** np.floor(np.log2(np.clip(8 / max(slide[l], 1e-6), 1, 8)) + .001))
            seen[i, ..., l] = ((yy // 2 * 3 + xx // 16 * 5 + frame0 + i) & 7) % every == 0
    halves = []
    fine = 4 * STEPS * FINE
    # The answer sums every sheet at 2 x 2 places in the texel; a live sample may lie anywhere in it.
    for i in (frames - 2, frames - 1):
        acc = 0
        for sy, sx in ((.25, .25), (.25, .75), (.75, .25), (.75, .75)):
            o = torch.tensor([sx, sy]).expand(size, size, 2)
            tau, c, _ = ray((layer_of[n // FINE], 1 / STEPS / FINE, look(i, torch.full((size, size), float(n)), o)) for n in range(fine))
            acc = acc + torch.cat([tau.sum((-1, -2))[..., None], _compose(tau, c, K)], -1) / 4
        halves.append(torch.stack([acc, acc]))
    halves = torch.stack(halves)
    v_ = halves[..., 1:].reshape(-1, 3)
    med = torch.maximum(v_.median(0).values, v_.mean(0) * 1e-3).clamp(min=1e-30)
    halves[..., 1:] /= med
    c = torch.stack(cs) / med
    s = seen[..., None]
    return dict(id=f"abstract-{seed}", tau=torch.stack(taus) * s, c=c * s, seen=seen, a=a, shear=shear, k=K, at=[frames - 2, frames - 1], halves=halves,
                label=dict(source="abstract", want=want, motion=kind, speed=v, range="abstract", split="train"))


def _phi(x):
    x = x.clamp(max=60)
    return torch.where(x < 1e-3, 1 - .5 * x, -torch.expm1(-x) / x.clamp(min=1e-4))


def _compose(tau, c, k):
    x = tau @ k.T
    front = torch.cumsum(x, -2) - x
    return (torch.exp(-front) * _phi(x) * c).sum(-2)
