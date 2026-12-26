"""Where molecules live: cheap steady-state rules, and the atoms they take. All APPROXIMATE unless marked.

G is the ultraviolet field in Habing units already dimmed by dust; the columns N are per cm2 from the star.
Atoms are conserved exactly: `partition` returns every carbon and oxygen atom in one place only.
"""
import numpy as np
import matter as m
from solve import njit
R_H2 = 3e-17          # H2 made on grains, cm3/s at normal dust (Jura 1975); times the local dust share
D0 = 3.4e-11          # H2 split per second at G = 1, unshielded: 5.8e-11 for the Draine field = 1.71 G (Sternberg et al. 2014)
PUMP = 9.             # ultraviolet pumpings per split (10-15 % of pumpings dissociate)
S1 = .06              # photons of 1-0 S(1) per pumping: about 1.6 % of the infrared cascade (Black & van Dishoeck 1987)

@njit(cache=True)
def h2_shield(N, b=2.):
    """Draine & Bertoldi 1996 eq. 37; b in km/s."""
    x = N / 5e14; return .965 / (1 + x / b) ** 2 + .035 / np.sqrt(1 + x) * np.exp(-8.5e-4 * np.sqrt(1 + x))
@njit(cache=True)
def h2_share(n, G, N, dust=1.):
    """2 n(H2) / n(H), formation against splitting."""
    return 1 / (1 + D0 * G * h2_shield(N) / (2 * R_H2 * dust * n))
@njit(cache=True)
def carbon(n, G, Av, xH2, C, O, NH2=0., NCO=0., T=30.):
    """Shares of the carbon in C+, C and CO. CO: Nelson & Langer 1997 steady state with extra shielding by CO and H2 (fit to the
    van Dishoeck & Black 1988 trend); C+/C: recombination on electrons and grains against ionisation."""
    # G is already dimmed as exp(-1.8 Av): put back the steeper laws of each process.
    g = G * np.exp(-.7 * Av); gc = G * np.exp(-1.2 * Av)
    th = 1 / (1 + (NCO / 3e14) ** .6) * np.exp(-(NH2 / 2.6e21))
    co = 1.2e-10 * g * th; chx = 5e-10 * g
    beta = 5e-10 * O / (5e-10 * O + chx / max(n * xH2 / 2, 1e-10)); form = 5e-16 * n * xH2 / 2 * beta
    f = form / (form + co + 1e-17)
    ion = 2.1e-10 * gc + 1e-16; rec = 1.8e-11 * (T / 30.) ** -.6 * n * C + 3e-15 * n
    cp = ion / (ion + rec)
    return (1 - f) * cp, (1 - f) * (1 - cp), f
@njit(cache=True)
def ice(n, G, O, T=30., Td=20.):
    """Share of the condensable oxygen that is water ice: sticking against ultraviolet and thermal desorption
    (balance of Hollenbach et al. 2009: yield 1e-3, 1e8 photons per cm2 and s at G = 1)."""
    stick = n * O * .25 * 1.45e4 * np.sqrt(T / 16.) ; off = 1e-3 * 1e8 * G / 4 + 1e10 * np.exp(-4800. / Td + 11.5)
    return stick / (stick + off + 1e-6 * n)
def grain_T(G): return 12.2 * np.maximum(G, 1e-3) ** .2 + 5.       # Hollenbach et al. 1991 form, warm floor

ICE_O_SHARE, OH_MAX = .22, 1e-7
def partition(n, G, Av, ab, NH2, NCO, dust=1., T=30.):
    """Atoms per H in each carrier. ab: gas-phase C and O per H before molecules, already less what silicate and carbon grains hold."""
    x = h2_share(n, G, NH2, dust); cp, c, co = carbon(n, G, Av, x, ab["C"], ab["O"], NH2, NCO, T); fz = ice(n, G, ab["O"], T, grain_T(G))
    C, O = ab["C"], ab["O"]; out = {}
    # Ices: the oxygen not in CO freezes as water with CO2, CH3OH; CO itself freezes only on grains below 20 K.
    w = fz * ICE_O_SHARE * O; cold = fz * 1 / (1 + np.exp((grain_T(G) - 19) / 1.))
    units = {"H2O": w, "CO2": .28 * w, "CO": .20 * w * cold, "CH3OH": .06 * w, "CH4": .03 * w}
    need = sum(units[k] * m.ICE_C.get(k, 0) for k in units); lim = np.minimum(1, .8 * C * co / np.maximum(need, 1e-30))
    for k in units: units[k] = units[k] * (lim if k in m.ICE_C else 1)
    iC = sum(units[k] * m.ICE_C.get(k, 0) for k in units); iO = sum(units[k] * m.ICE_O.get(k, 0) for k in units)
    # What ices hold leaves CO first, then atomic oxygen.
    CO = C * co - iC; left = O - iO - CO; bad = np.minimum(left, 0); CO = CO + bad
    out["ice"] = units; out["CO"] = CO; out["C+"] = C * cp; out["C"] = C * c - bad
    oh = np.minimum(OH_MAX * x * np.minimum(1, 100 / np.maximum(n, 1) + .02) , .1 * np.maximum(O - iO - CO, 0))
    h2o = np.minimum(1e-8 * x * (1 - fz) + 1e-9 * x, .1 * np.maximum(O - iO - CO, 0))
    out["OH"], out["H2O"] = oh, h2o; out["O"] = O - iO - CO - oh - h2o; out["H2"] = x / 2; out["H"] = 1 - x
    return out

@njit(cache=True)
def pdr_T(n, G, xH2, xCp, xO, Av):
    """Neutral gas temperature: photoelectric and cosmic-ray heating, collisional de-excitation of pumped H2, against [CII], [OI],
    CO and dust (Bakes & Tielens 1994; Tielens & Hollenbach 1985 forms)."""
    a, b = np.log(8.), np.log(8000.); Td = 12.2 * max(G, 1e-3) ** .2 + 5.
    for it in range(34):
        t = .5 * (a + b); T = np.exp(t); ne = n * (xCp + 1e-6); X = max(G, 1e-6) * np.sqrt(T) / ne
        eps = 4.87e-2 / (1 + 4e-3 * X ** .73) + 3.65e-2 * (T / 1e4) ** .7 / (1 + 2e-4 * X)
        heat = 1.3e-24 * eps * G + 3e-27
        gd = 1e-12 * np.sqrt(T) * np.exp(-1000 / T) * (1 - xH2) + 1.4e-12 * np.sqrt(T) * np.exp(-18100 / (T + 1200)) * xH2 / 2
        heat += PUMP * R_H2 * n * (1 - xH2) * 3.2e-12 * n * gd / (n * gd + 2e-7) * .5        # pumping = 9 x splitting = 9 x formation
        cH = 7.6e-10 * (T / 100) ** .14 * (1 - xH2) + 3.8e-10 * (T / 100) ** .14 * xH2 / 2
        c = (cH * n + 8.629e-6 / np.sqrt(T) * 2.15 / 4 * ne); up = c * 2 * np.exp(-91.2 / T)
        cool = xCp * up / (up + c + 2.3e-6) * 2.3e-6 * 1.26e-14 / 1.5
        q1 = 9.2e-11 * (T / 100) ** .67 * n; q2 = 4.3e-11 * (T / 100) ** .8 * n
        x1 = .6 * np.exp(-227.7 / T); f1 = q1 * x1 / (q1 * (1 + x1) + 8.9e-5 * .3); cool += xO * f1 * 8.9e-5 * .3 * 3.14e-14
        x2 = .2 * np.exp(-326.6 / T); f2 = q2 * x2 / (q2 * (1 + x2) + 1.75e-5); cool += xO * f2 * 1.75e-5 * 1.37e-14
        cool += 3.8e-33 * np.sqrt(T) * (T - Td) * (1 - .8 * np.exp(-75 / T)) * n
        cool += xH2 * (1 - xCp / 3e-4) * 2.5e-27 * n / (n + 600.) * (T / 10.) ** 2.4                # CO and friends, a fit by eye
        if heat > cool: a = t
        else: b = t
    return np.exp(.5 * (a + b))

def h2_lines(T, n, xH2, pump, names=None):
    """erg/s per H nucleus in each H2 line. pump: ultraviolet pumpings per H and second. Thermal part: each vibrational state is a
    two-level system above a thermal rotor (APPROXIMATE); cascade part: fixed photon yields, quenched above the same density."""
    names = names or list(m.H2L); T, n, xH2, pump = (np.asarray(a, float) for a in (T, n, xH2, pump)); out = []
    gH = 1e-12 * np.sqrt(T) * np.exp(-1000 / T); g2 = 1.4e-12 * np.sqrt(T) * np.exp(-18100 / (T + 1200)); q = n * (gH * (1 - xH2) + g2 * xH2 / 2)
    keepv = q / (q + 9e-7); keepc = 1 / (1 + q / 2e-7 * .2)
    Js = np.arange(14); Z = sum(m.h2_weight(J) * np.exp(-m.HCK * m.h2_energy(0, J) / T) for J in Js)
    for k in names:
        v, J, w, I, A, y = m.H2L[k]; ncr = {0: 0, 1: 0, 2: 5., 3: 60., 4: 3e2, 5: 2e3, 6: 8e3, 7: 2e4, 9: 1e5, 11: 4e5}[J] if v == 0 else 0
        p = m.h2_weight(J) * np.exp(-m.HCK * m.h2_energy(v, J) / T) / Z * (keepv ** min(v, 1) if v else 1 / (1 + ncr / n))
        e = m.H * m.C / (m.h2_um(k) * 1e-4); out.append(e * (A * p * xH2 / 2 + pump * S1 * y * (keepc if v else 1.)))
    return np.array(out)
