"""How many, and where. Inputs: a star-formation history and a seed. Every number is an expected count that a
seeded draw then turns into objects. APPROXIMATE; rates are normalised as stated and compared in the document."""
import numpy as np
from units import *
import pulsar as P

SFR0 = 1.65; AGE = 12e9


def sfh(t_back, total=1.0e11, sfr0=SFR0):
    """Milky-Way-like formation rate (Msun/yr) at look-back time: a constant part and an old exponential one."""
    tau = 2.5e9; k = (total - sfr0 * AGE) / (tau * (np.exp(AGE / tau) - 1) - AGE)
    return np.where(t_back < AGE, sfr0 + k * np.expm1(np.asarray(t_back, float) / tau), 0)


def kroupa(n=20000):
    m = np.geomspace(.08, 100, n); f = np.where(m < .5, m**-1.3, .5 * m**-2.3); dm = np.gradient(m); f = f / np.sum(f * m * dm); return m, f * dm  # per Msun formed


def remnants_per_mass(ns_min=8., bh_min=25.):
    """Remnants per solar mass formed: (white dwarfs over the life so far, neutron stars, black holes). bh_min is a sharp
    stand-in for a patchy boundary; moving it from 20 to 30 Msun moves the count from 3.0 to 1.7 per 1000 Msun."""
    m, n = kroupa(); return n[(m > 1) & (m < ns_min)].sum(), n[(m >= ns_min) & (m < bh_min)].sum(), n[m >= bh_min].sum()


def counts(total=1.0e11, sfr=SFR0, stars=6e10):
    """Expected numbers in a galaxy. total: mass ever formed; stars: mass alive now, in Msun."""
    wd, ns, bh = remnants_per_mass(); r = (ns + bh) * sfr
    return dict(neutron_stars=ns * total, black_holes=bh * total, core_collapse_per_century=100 * r, neutron_star_births_per_century=100 * ns * sfr,
                millisecond_pulsars=5e-7 * stars, magnetars=.2 * ns * sfr * 1.5e4, xdins_like=ns * sfr * 1e6, high_mass_xrb=55 / 1.65 * sfr, low_mass_xrb=135 / 6e10 * stars,
                cataclysmic=4.8e-6 / .043 * stars, novae_per_year=35 / 6e10 * stars, ns_mergers_per_myr=32 / 1.65 * sfr * .5 + 32 / 6e10 * stars * .5,
                long_grb_per_myr=2.2 * sfr, supersoft=1e-9 * stars)


def pulsars(rate_per_yr=.017, t_max=3e8, n=200000, seed=1):
    """Draw births uniformly in time and evolve each in closed form. Returns ages, P, Pdot, B, weight (objects per draw).
    Birth laws: P0 normal 0.30 +- 0.15 s, log B normal 12.65 +- 0.55 (PRIOR)."""
    g = np.random.default_rng(seed); t = g.random(n) * t_max; p0 = np.abs(g.normal(.3, .15, n)) + .01; b = 10**g.normal(12.65, .55, n)
    p, pd = P.spin(t, p0, b); return dict(age=t, p=p, pdot=pd, b=b, alive=P.alive(p, b), weight=rate_per_yr * t_max / n)


def events(seed, rate_per_yr, t0, t1, block=None):
    """Poisson events in [t0, t1) from hashed time blocks. Any window gives the same events: no history needed."""
    block = block or max(3 / rate_per_yr, 1e-3); out = []
    for k in range(int(np.floor(t0 / block)), int(np.floor(t1 / block)) + 1):
        g = np.random.default_rng([seed, k & 0xffffffff, (k >> 32) & 0xffffffff]); t = (k + g.random(g.poisson(rate_per_yr * block))) * block; out.append(np.sort(t))
    t = np.concatenate(out); return t[(t >= t0) & (t < t1)]


# --- where: kicked remnants in a disc, bulge and halo ----------------------------------------------
def accel(x):
    """Miyamoto-Nagai disc, Hernquist bulge, logarithmic halo; kpc and km/s. Milky-Way-like."""
    g = 4.30091e-6; R2 = x[:, 0]**2 + x[:, 1]**2; z = x[:, 2]; a, b, md = 3., .28, 6.8e10; s = np.sqrt(z * z + b * b); d = (R2 + (a + s)**2)**1.5
    r = np.sqrt(R2 + z * z) + 1e-6; mb, c = 5e9, 1.; h = -g * mb / (r * (r + c)**2); vh, rh = 186.**2 / 1., 12.; e = -vh / (r * r + rh * rh)
    f = -g * md / d; return np.stack([(f + h + e) * x[:, 0], (f + h + e) * x[:, 1], f * (a + s) / s * z + (h + e) * z], -1)


def kicked(sigma, n=4000, t_gyr=5., seed=2, dt=.0006):
    """Leapfrog a sample of disc-born remnants with a Maxwell kick (1D sigma, km/s). Used only to MEASURE the
    height and escape numbers that the engine then draws from; the engine never integrates orbits."""
    g = np.random.default_rng(seed); R = g.gamma(2, 2.6, n); f = g.random(n) * 2 * np.pi; x = np.stack([R * np.cos(f), R * np.sin(f), g.laplace(0, .06, n)], -1)
    vc = np.sqrt(np.maximum(-(accel(x) * x)[:, :2].sum(1), 0)); v = np.stack([-vc * np.sin(f), vc * np.cos(f), 0 * R], -1) + g.normal(0, sigma, (n, 3)); u = 1.0227  # kpc/Gyr per km/s
    a = accel(x)
    for _ in range(int(t_gyr / dt)):
        v += a * dt / 2 * u; x += v * dt * u; a = accel(x); v += a * dt / 2 * u
    return x, v
