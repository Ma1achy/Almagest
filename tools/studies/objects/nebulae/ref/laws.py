"""Short laws fitted to our runs (sim/) and light tables (light/). Each says what it was fitted to and where it stops holding."""
import numpy as np
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---- pulsar nebulae (runs p128, pS, p192: an eighth of a sphere, 128^3 and 192^3; steady power, uniform ejecta, no magnetic field)
def finger_length(age_over_start):
    """Head of the bubbles to tips of the fingers, over the mean radius. age_over_start: age / time the push on cooled ejecta began (10-50 yr is usual [PRIOR])."""
    return .35 * (1 - np.exp(-(np.log(np.maximum(age_over_start, 1)) / 2.0) ** 2))
def crab_radius(t_kyr, r1=1.7): """Mean radius, pc, while the pulsar's power is steady: t^1.2; 1.7 pc at 1 kyr is the Crab's own size."""; return r1 * t_kyr ** 1.2

# ---- bubbles in a star's own slow wind (run wA: cooled shell at Mach 7, slow wind ends at Rw)
def wind_stage(x):
    """x = mean bubble radius / outer radius of the slow wind. Returns spread of the front (rms / mean), share of the shell's gas in the densest tenth of directions, share of the sphere left as holes, finger length / radius."""
    return dict(spread=.40 * smooth(.2, 1.05, x) ** 1.0 + .02, clumped=.21 + .56 * smooth(.25, .95, x), holes=.12 + .45 * smooth(.25, 1.05, x), fingers=.29 * smooth(.2, .95, x))

# ---- planetary nebulae (runs e_*: 2D, warm shell at Mach 3)
def windlaw(c, g, b): """Density of the slow wind toward cos(angle from the pole) = c, over the equator's; g: pole over equator, b: how thick the belt."""; return 1 - (1 - g) * (1 - np.exp(-2 * b * c * c)) / (1 - np.exp(-2 * b))
def elongation(g): """Length over waist radius of the hot bubble. Holds for g 0.01-0.5 within 30 %. (r ~ g^(-1/5), the law for even gas, gives 1.4, 1.8, 2.5 at g 0.2, 0.05, 0.01.)"""; return g ** -.47
def surface(c, g, b): """Radius toward c over the waist's. Even push on wind gas falling as 1/r^2: speed ~ density^(-1/2)."""; return windlaw(c, g, b) ** -.47

# ---- remnants in lumpy gas (runs snr0-2: 3D, 144^3, rms ln density 0.5, 1, 1.5; n0 = 1, E = 1e51)
def density_power(a):
    """k in R ~ (mean density met)^-k, a = age / shell formation age. 1/6 while hot, 0.32 once cooled."""
    return .168 + .157 * smooth(.1, 1.1, a)
def cooled_brightness_power(): """Optical light per area of a cooled direction ~ (density)^m: the push n v^2 is the same all round and light ~ n v^2.41, so m = 1 - 2.41 / 2."""; return 1 - 2.41 / 2
def when_bright(n_over_mean, a, width=.9):
    """Share of its peak light a direction gives at age a (in shell times of the mean gas): each lights up at its own cooling age, a ~ n^-0.55, then fades within about a factor e of age."""
    x = np.log(np.maximum(a, 1e-6)) + .55 * np.log(n_over_mean); return np.where(x < 0, np.exp(-.5 * (x / .28) ** 2), np.exp(-.5 * (x / width) ** 2))
def snow_radius(t_kyr, n, E=1.): """Mean radius (runs s_0.1 and s_1 agree with Kim & Ostriker's shell formation within 6 %): power 0.31 +- 0.02 after it."""; ts, Rs = 44 * E ** .22 * n ** -.55, 22.6 * E ** .29 * n ** -.42; return np.where(t_kyr < ts, Rs * (t_kyr / ts) ** .4, Rs * (t_kyr / ts) ** .31)

# ---- light
def shock_o3(v, complete=True):
    """[O III] 5007 over H-beta behind a cooling shock of v km/s (light/shock.py; H-beta after Dopita & Sutherland). A front that has not yet cooled fully gives more: 5-20."""
    return (1.5 + 1.0 * smooth(120, 170, v)) * smooth(55, 85, v) * (1. if complete else 5.)
def o3_edge(kind, Tstar, logU):
    """Share of ionising photons left where O++ gives way to O+ (light/zones.py). Regions round massive stars: set by the hottest star. Planetary nebulae: set by U."""
    if kind == 'pn': return np.clip(.10 * 10 ** (-.62 * (logU + 2.4)), .04, .7) * (1 + 2.5 * np.exp(-(Tstar - 40000) / 9000.))
    return np.clip(np.interp(Tstar, [30000, 32000, 36000, 40000, 45000, 50000], [1., .62, .42, .24, .11, .05]) * 10 ** (-.45 * (logU + 2.3)), .03, 1.)
def he2_edge(Tstar): """Share of photons left at the edge of the He II core of a planetary nebula."""; return np.interp(Tstar, [60000, 90000, 130000, 180000], [1., .945, .82, .62])
def pn_o3(Tstar, logU): """Whole-nebula [O III] 5007 / H-beta of one that uses all its light."""; return np.interp(Tstar, [40000, 60000, 90000, 130000, 180000], [1.9, 6.6, 11.5, 14.8, 16.6]) * np.interp(logU, [-3.45, -2.8, -2.4], [.42, .77, 1.])
def pn_he2(Tstar): return np.interp(Tstar, [55000, 60000, 90000, 130000, 180000], [0, .011, .09, .285, .54])

# ---- pillars (runs k*: 2D, 1e11 photons/cm2/s on 3000 per cm3 gas, 4 pc)
def pillar_length(t_myr, sigma): """pc; how tall the tallest neutral gas stands before the wall, sigma: rms ln density. Grows for about 0.3 Myr. Scatter a factor 2."""; return 1.45 * sigma * (1 - np.exp(-t_myr / .15))
