"""The smallest table that gives the engine local surface light by feed, and its measured error.

FORM. For one window of rest-frame photon energy:  I(e, mu) = w * B(e, f T) * (1 - u + u mu) / (1 - u/2)
with ln w, ln f, u stored on (basis mix, log T, gravity). The observer at frequency ratio g then sees
    I_obs(e) = w * limb * B(e, g f T)        EXACTLY, because g^3 B(e/g, T) = B(e, g T),
so the existing blackbody-to-RGB table (one read at g f T) is all the shading needs. Windows overlap in rest energy so
that g from 0.3 to 1.6 stays inside. Lines are never put in here: they live in a list (LineRecord)."""
import numpy as np
import atmosphere as A, plasma as P
from grid import Surface, LT, GC, E

WINDOWS = {'visible': (1.05, 5.5), 'ultraviolet': (3.5, 13.5), 'X-ray': (200., 8000.)}
BASIS = ['solar', 'nucleus', 'he_wd', 'co_wd', 'rock']  # five corners; other feeds are weights over these
NT = LT.size  # every reference temperature
BLEND = {'poor': {'solar': 1.}, 'tde': {'solar': .78, 'he_wd': .22}, 'he_star': {'he_wd': .85, 'co_wd': .15}, 'fallback': {'co_wd': .65, 'rock': .35}, **{b: {b: 1.} for b in BASIS}}


def lnb(e, t): u = np.minimum(e / (P.KB * t / P.EV), 600); return 3 * np.log(e) - np.log(np.expm1(u)) + np.log(2 * P.HP * (P.EV / P.HP)**3 / P.CL**2)


def fit_window(ln_i, e, t):
    """Best (ln w, ln f) in the least-squares sense of ln I, weighted by the light in the window, by a search in f."""
    w = np.exp(np.clip(lnb(e, t) - lnb(e, t).max(), -12, 0))**.5; best = (1e9,)
    for lf in np.linspace(-.5, .9, 141):
        d = ln_i - lnb(e, t * np.exp(lf)); m = (w * d).sum() / w.sum(); s = (w * (d - m)**2).sum() / w.sum()
        if s < best[0]: best = (s, m, lf)
    return best[1], best[2], np.sqrt(best[0])


def build():
    """float16-able table [basis, T, gravity, window, 3]."""
    out = np.zeros((len(BASIS), NT, len(GC), 3, 3)); keep = np.linspace(0, LT.size - 1, NT).round().astype(int)
    for b, name in enumerate(BASIS):
        s = Surface(name)
        for i, it in enumerate(keep):
            t = 10**LT[it]
            for k in range(len(GC)):
                for v, (lo, hi) in enumerate(WINDOWS.values()):
                    m = (E >= lo) & (E <= hi); e = E[m]; ln = s.r[it, k][:, m] + lnb(e, t)
                    w, f, _ = fit_window(ln[2], e, t); wt = np.exp(np.clip(lnb(e, t) - lnb(e, t).max(), -12, 0)); lim = [(np.exp(ln[q] - ln[2]) * wt).sum() / wt.sum() for q in range(5)]
                    u = np.polyfit(A.MU, lim, 1); u = np.clip(u[0] / (u[0] + u[1]), 0, .95)  # law normalised at mu = 1/2
                    out[b, i, k, v] = w, f, u
    return 10**LT[keep], out


class Table:
    def __init__(self, t=None, d=None): self.t, self.d = build() if t is None else (t, d)

    def coeff(self, mix, t, g, window):
        """Blend of basis coefficients. mix: {basis: weight}."""
        t = np.atleast_1d(t); x = np.clip(np.interp(np.log(t), np.log(self.t), np.arange(NT)), 0, NT - 1.0001); i = x.astype(int); x = (x - i)[:, None]
        y = np.clip(np.atleast_1d(g) - GC[0], 0, len(GC) - 1.0001); k = y.astype(int); y = (y - k)[:, None]; v = list(WINDOWS).index(window); o = 0
        for n, w in mix.items(): d = self.d[BASIS.index(n)][:, :, v]; o = o + w * ((d[i, k] * (1 - x) + d[i + 1, k] * x) * (1 - y) + (d[i, k + 1] * (1 - x) + d[i + 1, k + 1] * x) * y)
        return o

    def intensity(self, name, e, t, g, mu, window='visible', shift=1.):
        t = np.atleast_1d(t).astype(float); c = self.coeff(BLEND[name], t, g, window); u = c[:, 2]; limb = (1 - u + u * mu) / (1 - u / 2)
        return np.exp(c[:, 0:1] + lnb(np.asarray(e)[None], (shift * np.exp(c[:, 1]) * t)[:, None])) * limb[:, None]


WGSL = """
// one read per basis mix used (1 or 2 for nearly every disc), rgba16float array texture: x = log T, y = gravity,
// layer = 3*basis + window. value = (ln w, ln f, u, 0). Hardware filtering does the interpolation.
struct Skin { w: f32, f: f32, u: f32 };
fn disc_skin(feed: vec4f /* basis a, basis b, blend, unused */, logT: f32, grav: f32, win: f32) -> Skin {
  let uv = vec2f((logT - 3.70) / 3.30, (grav - 3.0) * 0.5) * vec2f(55.0/56.0, 2.0/3.0) + vec2f(0.5/56.0, 0.5/3.0);
  let a = textureSampleLevel(skinTab, lin, uv, i32(3.0*feed.x + win), 0.0).xyz;
  let b = textureSampleLevel(skinTab, lin, uv, i32(3.0*feed.y + win), 0.0).xyz;
  let c = mix(a, b, feed.z);
  return Skin(exp(c.x), exp(c.y), c.z);
}
fn disc_light(T: f32, grav: f32, g: f32, mu: f32, feed: vec4f) -> vec3f {
  let s = disc_skin(feed, log2(T) * 0.30103 /* log10 */, grav, 0.0);
  return blackbody_rgb(g * s.f * T) * s.w * (1.0 - s.u + s.u * mu) / (1.0 - 0.5 * s.u);   // existing table
}
// Lines: per disc, a short list {E0, strength, q, width}. The camera samples a fixed energy E; a narrow line is seen only
// where g*E0 falls in the band, so ADD strength * g^3 * band_response(g*E0)  -- never sample a line as part of B.
fn disc_line(l: LineRecord, r: f32, g: f32) -> vec3f { return l.strength * pow(r, -l.q) * g*g*g*g * band_rgb(g * l.e0) / l.e0; }
"""


def error(table, name, window='visible', wave=None):
    """RMS and worst error (magnitudes) of the table against the reference over T >= 6000 K, all gravities and angles."""
    lo, hi = {'visible': (1.65, 3.3), 'ultraviolet': (4.1, 13.), 'X-ray': (300., 5000.)}[window]; e = np.geomspace(lo, hi, 24); s = Surface(name); d = []
    for lt in np.arange(3.79 if window != 'X-ray' else 6.0, 6.95, .083):
        for g in (3.3, 4., 4.7):
            for mu in (.2, .5, .9): a = s.intensity(e, 10**lt, g, mu)[0]; b = table.intensity(name, e, 10**lt, g, mu, window)[0]; d.append((-2.5 * np.log10(np.trapezoid(b, e) / np.trapezoid(a, e)), np.sqrt(np.average((2.5 * np.log10(b / a))**2, weights=a * e))))
    d = np.array(d); return np.sqrt((d[:, 0]**2).mean()), abs(d[:, 0]).max(), np.sqrt((d[:, 1]**2).mean())


if __name__ == '__main__':
    T = Table(); np.savez_compressed('engine_table.npz', t=T.t.astype(np.float32), d=T.d.astype(np.float16)); print('bytes as rgba16f', T.d[..., 0].size * 8)
    for n in BLEND: print(f'{n:9s}', *('%s rms %.3f max %.3f in-band %.3f |' % (w[:4], *error(T, n, w)) for w in WINDOWS))
    for n in ('solar', 'he_wd', 'co_wd', 'rock'):  # what doing nothing costs
        s = Surface(n); e = np.geomspace(1.65, 3.3, 24); d = [2.5 * np.log10(np.trapezoid(np.exp(lnb(e, 10**l)), e) / np.trapezoid(s.intensity(e, 10**l, 4., .5)[0], e)) for l in (3.8, 4., 4.3, 4.6, 5., 5.5, 6, 6.5)]; print(n, 'plain blackbody error, mag at log T 3.8 4 4.3 4.6 5 5.5 6 6.5:', np.round(d, 2))
