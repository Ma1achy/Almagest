"""Lines in visible and ultraviolet light, kept apart from the smooth spectrum.

1. `width(...)`: how much light a line takes out of (positive) or adds to the smooth spectrum of a thick disc patch,
   by solving the transfer through the atmosphere of atmosphere.py. APPROXIMATE: thermal populations, so real cores and
   all emission from the hot upper layers are missed; strengths and pressure widths typed from memory (PRIOR).
2. `EMISSION`: what is actually seen in emission, by kind of disc, from observation."""
import numpy as np
import atmosphere as A, feeds as F, plasma as P

# name: (wavelength A, element, stage, lower level eV, weight of lower level, oscillator strength, pressure FWHM in A at n_e = 1e17, power, wing)
LINES = {
    'Ly alpha': (1215.7, 'H', 0, 0., 2, .4164, .6, .67, 'stark'), 'H alpha': (6562.8, 'H', 0, 10.199, 8, .6407, 11., .68, 'stark'), 'H beta': (4861.3, 'H', 0, 10.199, 8, .1193, 48., .68, 'stark'),
    'H gamma': (4340.5, 'H', 0, 10.199, 8, .0447, 65., .68, 'stark'), 'H delta': (4101.7, 'H', 0, 10.199, 8, .0221, 100., .68, 'stark'),
    'He I 3889': (3888.6, 'He', 0, 19.820, 3, .0645, 1.7, 1., 'lor'), 'He I 4471': (4471.5, 'He', 0, 20.964, 9, .123, 12., .9, 'lor'), 'He I 5876': (5875.7, 'He', 0, 20.964, 9, .610, 3.5, 1., 'lor'),
    'He I 6678': (6678.2, 'He', 0, 21.218, 3, .710, 7., 1., 'lor'), 'He I 7065': (7065.2, 'He', 0, 20.964, 9, .069, 4., 1., 'lor'), 'He II 1640': (1640.4, 'He', 1, 40.813, 8, .6407, .8, .7, 'stark'), 'He II 4686': (4685.7, 'He', 1, 48.371, 18, .8421, 3.3, .83, 'stark'),
    'C II 4267': (4267.2, 'C', 1, 18.046, 10, .95, 1.5, 1., 'lor'), 'C III 4650': (4648.8, 'C', 2, 29.535, 3, .77, .7, 1., 'lor'), 'C IV 1549': (1549.1, 'C', 3, 0., 2, .286, .05, 1., 'lor'), 'C I 9094': (9088., 'C', 0, 7.488, 9, .5, 3., 1., 'lor'),
    'N V 1240': (1240.1, 'N', 4, 0., 2, .234, .03, 1., 'lor'), 'N II 4630': (4630.5, 'N', 1, 18.483, 9, .4, .8, 1., 'lor'), 'N III 4640': (4640.6, 'N', 2, 30.46, 6, .55, .5, 1., 'lor'),
    'O I 7774': (7773.4, 'O', 0, 9.146, 5, .92, .6, 1., 'lor'), 'O II 4650': (4649.1, 'O', 1, 22.999, 12, .45, .6, 1., 'lor'), 'O V 1371': (1371.3, 'O', 4, 19.689, 3, .19, .05, 1., 'lor'),
    'Na I D': (5891.6, 'Na', 0, 0., 2, .961, .8, 1., 'lor'), 'Mg II 2800': (2799.1, 'Mg', 1, 0., 2, .911, .1, 1., 'lor'), 'Mg II 4481': (4481.2, 'Mg', 1, 8.864, 10, .935, 1.2, 1., 'lor'), 'Mg I b': (5178.1, 'Mg', 0, 2.712, 9, .136, .5, 1., 'lor'),
    'Si II 6355': (6355.2, 'Si', 1, 8.121, 2, 1.17, 1., 1., 'lor'), 'Si IV 1397': (1396.8, 'Si', 3, 0., 2, .767, .05, 1., 'lor'), 'Ca II K+H': (3945.2, 'Ca', 1, 0., 2, .95, .2, 1., 'lor'), 'Ca II triplet': (8580., 'Ca', 1, 1.697, 10, .068, .4, 1., 'lor'),
    'Fe II 5169': (5169.0, 'Fe', 1, 2.891, 6, .023, .1, 1., 'lor'), 'Fe II 2600': (2599.4, 'Fe', 1, 0., 10, .239, .05, 1., 'lor')}


def shape(name, wave, t, ne, turb=10e5):
    """Line profile per Hz, normalised, [depths, wave]."""
    lam, el, st, _, _, _, w17, pw, kind = LINES[name]; mass = F.A[F.EL.index(el)] * 1.6605e-24; dop = lam * np.sqrt(2 * P.KB * t / mass + turb**2) / P.CL
    g = w17 * (ne / 1e17)**pw / 2; x = wave[None] - lam; s = np.sqrt(g**2 + dop**2)[:, None]
    core = np.exp(-(x / dop[:, None])**2) / (np.sqrt(np.pi) * dop[:, None]); f = (g / (g + dop))[:, None]
    wing = 1 / (2.3963 * s) / (1 + (x / s)**2)**1.25 if kind == 'stark' else s / np.pi / (x**2 + s**2)  # Holtsmark wing x^-5/2, or Lorentz x^-2
    return ((1 - f) * core + f * wing) * lam**2 / (P.CL * 1e8)


def width(name, slab, mu_index=2, nw=161):
    """Equivalent width in Angstrom at one of the 5 fixed angles; also the profile. Positive = dark line."""
    lam, el, st, chi, gl, fosc, *_ = LINES[name]; ie = F.EL.index(el)
    if slab.x[ie] <= 0: return 0., None, None
    x = np.sinh(np.linspace(-6.5, 6.5, nw)); wave = lam * (1 + x / x[-1] * .06); e = np.array([P.HP * P.CL / (lam * 1e-8) / P.EV]); t = slab.t
    eos = P.saha(slab.x, t, p=slab.g * slab.m); u = sum(P.SP.g[k] * np.exp(-P.SP.ex[k] / (P.KB * t / P.EV)) for k in P.SP.key[(ie, st)])
    n = eos['per_gram'][ie] * eos['frac'][el][:, st] * gl * np.exp(-chi / (P.KB * t / P.EV)) / u
    kl = (.02654 * fosc * n)[:, None] * shape(name, wave, t, eos['ne']) * (1 - np.exp(-e / (P.KB * t / P.EV)))[:, None]
    i = np.searchsorted(slab.e, e[0]); q = np.log(e[0] / slab.e[i - 1]) / np.log(slab.e[i] / slab.e[i - 1]); kc = np.exp(np.log(slab.ka[:, i - 1]) * (1 - q) + np.log(slab.ka[:, i]) * q)
    b = np.repeat(A.planck(e, t), nw, 1); sc = np.repeat(slab.sc[:, :1], nw, 1); up = A.feautrier(kc[:, None] + kl, sc, b, slab.m, iters=6)[4][mu_index]; c0 = A.feautrier(np.repeat(kc[:, None], 3, 1), sc[:, :3], b[:, :3], slab.m, iters=6)[4][mu_index][0]
    d = 1 - up / c0; return np.trapezoid(d, wave), wave, 1 - d


# Rest-frame equivalent widths in Angstrom of EMISSION actually observed; labels in the document. Line, width, speed FWHM km/s.
EMISSION = {
    'quasar': {'Ly alpha': (90, 5000), 'N V 1240': (15, 5000), 'Si IV 1397': (8, 5000), 'C IV 1549': (25, 5000), 'C III] 1909': (20, 6000), 'Mg II 2800': (32, 4000), 'Fe II ultraviolet bump': (60, 0), 'H beta': (46, 4000), 'Fe II 4570 bump': (30, 0), 'He I 5876': (5, 4000), 'H alpha': (195, 4000)},
    'quiet white-dwarf disc, hydrogen': {'H alpha': (80, 1200), 'H beta': (60, 1300), 'H gamma': (45, 1400), 'He I 5876': (15, 1300), 'He II 4686': (5, 1500), 'Ca II triplet': (15, 1200)},
    'quiet white-dwarf disc, helium': {'He I 5876': (40, 2000), 'He I 6678': (25, 2000), 'He I 7065': (30, 2000), 'He I 4471': (15, 2000), 'He II 4686': (15, 2200)},
    'X-ray binary, hydrogen': {'H alpha': (5, 1000), 'H beta': (1.5, 1000), 'He II 4686': (3, 1000), 'N III 4640': (3, 1200)},
    'X-ray binary, carbon-oxygen': {'C III 4650': (3, 1500), 'O II 4650': (2, 1500), 'C II 4267': (1, 1500)},
    'rocky debris gas': {'Ca II triplet': (20, 800), 'Fe II 5169': (1.5, 800), 'O I 7774': (1, 800), 'Mg I b': (.5, 800)}}
