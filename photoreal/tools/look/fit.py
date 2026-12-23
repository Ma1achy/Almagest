"""FILTERS of src/graph/looks.ts: Hubble F625W, F555W and F475W to linear Rec.709.

Least squares on the colour the CIE 1931 observer sees, for black bodies with
and without dust, a redshifted 4000 A break and nebular lines. Each target's
scale is free, so only chromaticity is fitted. Run: python3 tools/look/fit.py
"""
import numpy as np

BANDS = {'f625w': (550, 710), 'f555w': (465, 615), 'f475w': (400, 550)}
WAVE = np.arange(360, 981, 2.)
LUMA = np.array([.212639, .715169, .072192])
TO_RGB = np.array([[3.2404542, -1.5371385, -.4985314], [-.969266, 1.8760108, .041556], [.0556434, -.2040259, 1.0572252]])

def observer(l):
    """CIE 1931, the multi-lobe fit of Wyman, Sloan & Shirley (2013)."""
    g = lambda m, a, b: np.exp(-.5*((l-m)*np.where(l < m, a, b))**2)
    return np.stack([.362*g(442, .0624, .0374) + 1.056*g(599.8, .0264, .0323) - .065*g(501.1, .049, .0382),
                     .821*g(568.8, .0213, .0247) + .286*g(530.9, .0613, .0322),
                     1.217*g(437, .0845, .0278) + .681*g(459, .0385, .0725)], -1)

def black_body(t):
    return 1/np.expm1(1.4387769e7/(WAVE*t))/WAVE**5

def spectra():
    """(f_lambda, weight) pairs."""
    for t in (2800, 3500, 4200, 5000, 5800, 7000, 9000, 13000, 25000):
        for av in (0, 1, 2.5):
            yield black_body(t)*10**(-.4*av*(WAVE/550)**-1.3), 2.5
    for z in (0, .15, .3, .5):
        f = black_body(4600)
        yield np.where(WAVE < 400*(1+z), .45*f, f), 1.
    line = lambda c: np.exp(-.5*((WAVE-c)/3)**2)
    for o3 in (0, .5, 1, 2, 4):
        f = line(656.3)*2.86*1.35 + line(486.1) + o3*(line(500.7)+line(495.9)/3)
        yield f, .5
        star = black_body(15000)
        yield f/f.sum()*star.sum()*.5 + star, .5

def through(f):
    """Mean f_nu a photon counter reads in each filter."""
    out = []
    for lo, hi in BANDS.values():
        w = (WAVE >= lo) & (WAVE <= hi)
        out.append((f*WAVE)[w].sum()/(1/WAVE[w]).sum())
    return np.array(out)

def fit(ridge=.004):
    source, target, weight = [], [], []
    for f, w in spectra():
        v, rgb = through(f), TO_RGB @ (observer(WAVE)*f[:, None]).sum(0)
        source.append(v/v.mean()); target.append(rgb/(rgb@LUMA)); weight.append(w)
    a, b, q = np.array(source), np.array(target), np.sqrt(weight)[:, None]
    prior, scale = ridge*len(a)*np.eye(3), np.ones(len(a))
    for _ in range(30):
        m = np.linalg.solve((a*q).T@(a*q)+prior, (a*q).T@(b*scale[:, None]*q)+prior).T
        p = a@m.T
        scale = np.clip((p*b).sum(1)/(b*b).sum(1), .3, 3)
    return m/(m.sum(1)@LUMA)

if __name__ == '__main__':
    print(np.array2string(fit(), precision=5, separator=', '))
