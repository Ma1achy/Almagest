"""What the disc is made of. Mass fractions by feeding source, and the mixing-against-settling estimate.

Solar values: Asplund et al. 2009 (PRIOR). Everything else is a recipe with its reason beside it: real
objects scatter by factors of 2 to 10 in the trace elements. Titles are for captions."""
import numpy as np

EL = ['H', 'He', 'C', 'N', 'O', 'Ne', 'Na', 'Mg', 'Si', 'S', 'Ca', 'Fe']
Z = np.array([1, 2, 6, 7, 8, 10, 11, 12, 14, 16, 20, 26])
A = np.array([1.008, 4.0026, 12.011, 14.007, 15.999, 20.18, 22.99, 24.305, 28.085, 32.06, 40.078, 55.845])
SUN = np.array([.7381, .2485, 2.36e-3, 6.9e-4, 5.73e-3, 1.26e-3, 2.9e-5, 7.1e-4, 6.6e-4, 3.1e-4, 6.4e-5, 1.29e-3])


def _mix(**kw):
    x = np.array([kw.get(e, 0.) for e in EL]); return x / x.sum()


def metals(scale, nitrogen=None):
    """Solar pattern with metals times `scale`. Nitrogen is secondary: N/O rises with O/H."""
    x = SUN.copy(); x[2:] *= scale; x[3] *= (nitrogen or max(scale, 1.)) ; x[0] = (1 - x[1:].sum()); return x / x.sum()


_tail = {e: SUN[i] for i, e in enumerate(EL) if e in ('Ne', 'Na', 'Mg', 'Si', 'S', 'Ca', 'Fe')}
FEEDS = {
    'solar': (SUN / SUN.sum(), 'hydrogen-rich companion (solar)'),
    'poor': (metals(.01), 'old metal-poor companion (1/100 solar)'),
    'nucleus': (metals(3.), 'galactic-centre gas (3 x solar, N x 9)'),
    # CNO-cycle ash: nearly all C and O turned to N; total CNO number conserved.
    'he_wd': (_mix(He=.98, C=2.e-4, N=9.6e-3, O=6e-4, **_tail), 'helium white dwarf (CNO ash)'),
    'he_star': (_mix(He=.80, C=.14, O=.045, N=0., **{**_tail, 'Ne': .012}), 'stripped helium star, partly burnt'),
    'co_wd': (_mix(C=.48, O=.49, **{**_tail, 'Ne': .02}), 'carbon-oxygen white dwarf'),
    # Mixed debris of an evolved main-sequence star whose core has turned C into N.
    'tde': (_mix(H=.55, He=.436, C=4e-4, N=5.2e-3, O=4.6e-3, **_tail), 'torn-apart evolved star'),
    'rock': (_mix(O=.30, Mg=.155, Si=.162, Fe=.33, S=.019, Ca=.017, Na=.0018, C=.0007), 'rocky planet or asteroid debris'),
    # Inner ejecta of a massive star, smoothed over its layers. The true mix depends on the mass cut.
    'fallback': (_mix(He=.10, C=.05, O=.52, Ne=.08, Mg=.04, Si=.09, S=.04, Ca=.005, Fe=.075), 'supernova fallback'),
}


def mass_fractions(name): return FEEDS[name][0]


def per_gram(x):
    """Atoms of each element per gram."""
    return np.asarray(x) / A * 6.02214e23


def number_over_solar(x):
    """[X/H]-like enhancement of the number per gram against solar, not in log."""
    return per_gram(x) / per_gram(SUN / SUN.sum())


def settling_over_mixing(t, rho, omega, alpha, a_ion=56., z_ion=10., a_gas=1.3, z_gas=1.):
    """Ratio (time turbulence needs to mix one scale height) / (time a heavy ion needs to sink through it).
    Far below 1 means the disc stays mixed. Ion friction is Spitzer's (Coulomb log 10), APPROXIMATE."""
    k, mp, e = 1.380649e-16, 1.6726e-24, 4.8032e-10
    cs = np.sqrt(k * t / (a_gas * mp / 2)); h = cs / omega; n = rho / (a_gas * mp)
    nu = 4 * np.sqrt(2 * np.pi) / 3 * n * (z_ion * z_gas)**2 * e**4 * 10 / (np.sqrt(a_gas * mp) * (k * t)**1.5) / a_ion
    sink = nu / omega**2  # h / (g/nu) with g = omega^2 h
    mix = 1 / (alpha * omega)
    return mix / sink


def grain_scale_height(stokes, alpha):
    """h_dust / h_gas = sqrt(alpha / (alpha + St)) (Dubrulle 1995 form, PRIOR). Here solids DO separate."""
    return np.sqrt(alpha / (alpha + stokes))
