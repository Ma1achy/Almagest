"""Lines from a disc close to a hole, carried by the same frequency ratio g as all other light.
EXACT for a thin equatorial disc on circular orbits in Kerr space-time (rays and g from ../compact-objects).
APPROXIMATE: emission falling as r^-q, isotropic or a chosen limb law, nothing from inside the last stable orbit."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'compact-objects'))
import disc as D, rays as R

FE = {'Fe I-XVII K alpha': 6.40, 'Fe XXV': 6.70, 'Fe XXVI': 6.97, 'Fe K beta': 7.06, 'O VIII Ly alpha': .654, 'N VII Ly alpha': .500, 'C VI Ly alpha': .367, 'Fe XVII L': .826}


def polar_screen(inc, a, nr=220, nphi=180, rmax=400., N=30):
    """Rays packed logarithmically toward the hole. Returns trace state plus the solid-angle weight of each ray (r_g^2)."""
    lr = np.linspace(np.log(.8), np.log(rmax * 1.05 + 5), nr + 1); s = np.exp((lr[1:] + lr[:-1]) / 2); ph = (np.arange(nphi) + .5) / nphi * 2 * np.pi
    S, Ph = np.meshgrid(s, ph, indexing='ij'); w = S * S * (lr[1] - lr[0]) * 2 * np.pi / nphi
    ry, st = D.trace(R.camera_infinity((S * np.cos(Ph)).ravel(), (S * np.sin(Ph)).ravel(), inc, a), a, N, None, rmax, 1); st['w'] = w.ravel(); st['mu'] = emission_mu(ry, st); return st


def emission_mu(ry, st, order=0):
    """Cosine to the disc normal in the gas frame: p_theta/r over the emitted energy = g sqrt(eta)/r. Exact on the equator."""
    return np.where(st['hit'][order], np.clip(st['g'][order] * np.sqrt(np.maximum(ry.eta, 0)) / np.maximum(st['R'][order], 1), 0, 1), 0)


def profile(st, e_rest=6.4, q=3., rin=None, rout=400., bins=None, limb=None):
    """Photon flux per keV against observed keV, normalised to unit photons. I_obs(E) = g^3 I_em(E/g); a line
    I_em = eps delta(E' - E0) gives g^4 eps delta(E - g E0) in energy, one power of g less in photons."""
    bins = np.linspace(.5, 10, 951) if bins is None else bins; h = st['hit'][0]; r, g, w = st['R'][0], st['g'][0], st['w']
    ok = h & (r <= rout) & (r >= (rin or 0)); eps = np.where(ok, np.maximum(r, 1e-9)**-q, 0) * (1 if limb is None else limb(st['mu']))
    f = np.histogram(g * e_rest, bins, weights=w * eps * g**3 * ok)[0]; f = f / np.maximum(f.sum() * np.diff(bins), 1e-300); return (bins[1:] + bins[:-1]) / 2, f


def smooth(f, k=5): w = np.hanning(k + 2)[1:-1]; return np.convolve(f, w / w.sum(), 'same')


def flat_diskline_g(r, phi, inc):
    """Fabian et al. (1989) shift: exact orbit and gravity, straight rays. Used as an outside check at large r."""
    return np.sqrt(1 - 3 / r) / (1 + np.cos(phi) * np.sin(inc) / np.sqrt(r))


def kepler_profile(v, vout, inc, p=1.5, x_in=.05, n=400, thick=False):
    """Line of a flat Keplerian disc, r in units of the outer edge, brightness r^-p; v and vout in the same unit.
    `thick`: Horne & Marsh (1986) shear broadening, brightness x sqrt(1 + (2 sin i tan i sin 2phi)^2) form."""
    r = np.geomspace(x_in, 1, n); ph = np.linspace(0, 2 * np.pi, 720, endpoint=False); Rr, Ph = np.meshgrid(r, ph, indexing='ij')
    w = Rr**(2 - p) * (np.abs(np.cos(inc)) * np.sqrt(1 + (2 * np.sin(inc) * np.tan(inc) * np.sin(2 * Ph))**2) if thick else 1.)
    dv = v[1] - v[0]; f = np.histogram(vout * np.sin(inc) * Rr**-.5 * np.sin(Ph), np.append(v - dv / 2, v[-1] + dv / 2), weights=w)[0]; return f / f.max()
