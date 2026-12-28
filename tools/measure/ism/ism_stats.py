"""ISM statistics vector S (DESIGN.md §2.2) on 2D column maps and 3D cubes.

The same definitions run on simulation projections, sky windows and GPU
readbacks. S1, S2, S3, S5, S6 and S8 have TypeScript twins in
tests/unit/makers/cosmos/galaxy/physics/dust/gas/sampling/stats.ts; keep both in step (ism-stats-parity.test.ts).

Conventions. A map `a` is positive, shape (ny, nx); x is the column axis.
s = ln(a / mean a). Filters are separable Gaussians with scipy's
'reflect' boundary and radius int(4 sigma + 0.5). Fits are least squares
in natural logs. Counts are per 10^4 pixels.
"""
import numpy as np
from scipy import ndimage

TRUNCATE = 4.0


def log_field(a, mask=None):
    a = np.asarray(a, np.float64)
    m = np.ones(a.shape, bool) if mask is None else mask
    return np.log(a / a[m].mean())


def smooth(f, sigma):
    if sigma <= 0:
        return np.asarray(f, np.float64)
    return ndimage.gaussian_filter(np.asarray(f, np.float64), sigma, mode='reflect', truncate=TRUNCATE)


def fit_slope(x, y):
    """Least-squares slope of ln y against ln x, over finite positive pairs."""
    x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    ok = (x > 0) & (y > 0) & np.isfinite(y)
    if ok.sum() < 2:
        return float('nan')
    lx, ly = np.log(x[ok]), np.log(y[ok])
    lx0 = lx - lx.mean()
    return float((lx0 * (ly - ly.mean())).sum() / (lx0 * lx0).sum())


# ---------------------------------------------------------------- S1 PDF

def pdf_stats(a, mask=None, tail_q=0.95):
    """Log-column PDF: sigma, skew and excess kurtosis of s; Hill tail slope.

    tail_alpha is the slope of dP/ds ∝ exp(alpha s) above the tail_q
    quantile of a (Hill estimator), so a lognormal gives a steep negative
    value and a self-gravitating tail -1.5 to -2.5 (Burkhart 2018).
    """
    a = np.asarray(a, np.float64)
    v = a[mask] if mask is not None else a.ravel()
    n = v / v.mean()
    s = np.log(n)
    mu, sd = s.mean(), s.std()
    z = (s - mu) / sd
    srt = np.sort(n)
    k = int(np.floor((1 - tail_q) * srt.size))
    top = srt[srt.size - k:]
    tmin = srt[srt.size - k - 1]
    hill = float(k / np.log(top / tmin).sum()) if k > 0 else float('nan')
    return dict(
        sigma_s=float(sd),
        mean_s=float(mu),
        skew_s=float((z ** 3).mean()),
        kurt_s=float((z ** 4).mean() - 3),
        sigma_lin=float(n.std()),
        s_tail=float(np.log(tmin)),
        tail_alpha=-hill,
        mass_frac_z3=float(n[z > 3].sum() / n.sum()),
    )


# ---------------------------------------------------------------- S2 spectrum

def shell_spectrum(f):
    """Shell sums of |F|^2 at integer k in units of 1/min(nx, ny).

    Returns k = 1 .. n/2 - 1, E(k), and the power split by direction:
    Ex where the wavevector is within 30 degrees of the x axis, Ey within
    30 degrees of the y axis.
    """
    f = np.asarray(f, np.float64)
    ny, nx = f.shape
    n = min(nx, ny)
    P = np.abs(np.fft.fft2(f - f.mean())) ** 2 / f.size ** 2
    kx = np.fft.fftfreq(nx) * n
    ky = np.fft.fftfreq(ny) * n
    KX, KY = np.meshgrid(kx, ky)
    K = np.sqrt(KX * KX + KY * KY)
    b = np.floor(K + 0.5).astype(int)
    kb = np.arange(1, n // 2)
    sel = (b >= 1) & (b < n // 2)
    E = np.bincount(b[sel], P[sel], minlength=n // 2)[1:n // 2]
    tan30 = np.tan(np.pi / 6)
    alongx = sel & (np.abs(KY) <= tan30 * np.abs(KX))
    alongy = sel & (np.abs(KX) <= tan30 * np.abs(KY))
    Ex = np.bincount(b[alongx], P[alongx], minlength=n // 2)[1:n // 2]
    Ey = np.bincount(b[alongy], P[alongy], minlength=n // 2)[1:n // 2]
    return kb, E, Ex, Ey


def power_stats(a, mask=None, kmin=4, kmax=None, apodise=False):
    """S2: slopes of E(k) for ln N and N over 4 px < wavelength < L/4."""
    s = log_field(a, mask)
    n = np.exp(s)
    if apodise:
        w = tukey2(s.shape)
        s = (s - s.mean()) * w
        n = (n - n.mean()) * w
    out = {}
    for tag, f in (('s', s), ('N', n)):
        kb, E, Ex, Ey = shell_spectrum(f)
        top = kmax if kmax is not None else min(f.shape) // 4
        r = (kb >= kmin) & (kb <= top)
        out[f'slope_{tag}'] = fit_slope(kb[r], E[r])
        out[f'aniso_{tag}'] = float(Ex[r].sum() / Ey[r].sum()) if Ey[r].sum() > 0 else float('nan')
    return out


def tukey2(shape, alpha=0.25):
    def t(n):
        x = (np.arange(n) + 0.5) / n
        w = np.ones(n)
        e = x < alpha / 2
        w[e] = 0.5 * (1 - np.cos(2 * np.pi * x[e] / alpha))
        e = x > 1 - alpha / 2
        w[e] = 0.5 * (1 - np.cos(2 * np.pi * (1 - x[e]) / alpha))
        return w
    return np.outer(t(shape[0]), t(shape[1]))


# ---------------------------------------------------------------- S3 Δ-variance

def gauss_kernel(sigma):
    r = int(TRUNCATE * sigma + 0.5)
    x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    return k / k.sum()


def conv_zero(f, sigma):
    """Separable Gaussian with zeros outside the map."""
    k = gauss_kernel(sigma)
    g = ndimage.convolve1d(f, k, axis=0, mode='constant', cval=0.0)
    return ndimage.convolve1d(g, k, axis=1, mode='constant', cval=0.0)


def delta_variance(a, mask=None, lags=None, ratio=1.5):
    """S3: Ossenkopf+2008 masked Mexican-hat Δ-variance of ln N.

    Core Gaussian sigma = L/2, annulus sigma = ratio L/2. Returns lags,
    Δ-variance, the fitted log slope and the lag of the maximum.
    """
    s = log_field(a, mask)
    w = np.ones(s.shape) if mask is None else mask.astype(np.float64)
    s = np.where(w > 0, s, 0.0)
    if lags is None:
        top = min(s.shape) / 4
        lags = [2 ** (i / 2) for i in range(2, 40) if 2 ** (i / 2) <= top]
    dv = []
    for L in lags:
        wc, wa = conv_zero(w, L / 2), conv_zero(w, ratio * L / 2)
        fc, fa = conv_zero(w * s, L / 2), conv_zero(w * s, ratio * L / 2)
        ok = (wc > 1e-6) & (wa > 1e-6) & (w > 0)
        d = np.zeros(s.shape)
        d[ok] = fc[ok] / wc[ok] - fa[ok] / wa[ok]
        wt = np.where(ok, wc * wa, 0.0)
        dv.append(float((wt * d * d).sum() / wt.sum()))
    lags = np.asarray(lags, np.float64)
    dv = np.asarray(dv)
    return dict(lags=lags.tolist(), dvar=dv.tolist(), slope=fit_slope(lags, dv),
                peak_lag=float(lags[int(np.argmax(dv))]))


# ---------------------------------------------------------------- S5 Minkowski

NU = tuple(np.round(np.arange(-2, 2.01, 0.5), 2))


def minkowski(a, mask=None, nu=NU, sigma=1.0):
    """S5: area, boundary and Euler characteristic of {u >= nu} per pixel.

    u is ln N smoothed by sigma and standardised. The Euler
    characteristic is Gray's 2x2 quad count (Q1 - Q3) / 4, the mean of
    the 4- and 8-connected values, so it is odd under complement for a
    symmetric field. Gaussian reference for V2 uses the
    measured gradient variance: V2_G = lam / (2 pi)^1.5 nu exp(-nu^2/2).
    """
    u = smooth(log_field(a, mask), sigma)
    u = (u - u.mean()) / u.std()
    ny, nx = u.shape
    gx = u[:, 2:] - u[:, :-2]
    gy = u[2:, :] - u[:-2, :]
    lam = 0.5 * ((gx ** 2).mean() + (gy ** 2).mean()) / 4
    v0, v1, v2, vg = [], [], [], []
    for t in nu:
        e = u >= t
        p = np.zeros((ny + 2, nx + 2), bool)
        p[1:-1, 1:-1] = e
        F = int(e.sum())
        q = p[:-1, :-1].astype(int) + p[:-1, 1:] + p[1:, :-1] + p[1:, 1:]
        chi = ((q == 1).sum() - (q == 3).sum()) / 4
        per = (e[:, 1:] != e[:, :-1]).sum() + (e[1:, :] != e[:-1, :]).sum()
        v0.append(F / u.size)
        v1.append(per / (4 * u.size))
        v2.append(chi / u.size)
        vg.append(lam / (2 * np.pi) ** 1.5 * t * np.exp(-t * t / 2))
    v2a, vga = np.asarray(v2), np.asarray(vg)
    i1, j1 = list(nu).index(-1.0), list(nu).index(1.0)
    amp = abs(v2a[i1]) + abs(v2a[j1])
    return dict(nu=list(map(float, nu)), v0=v0, v1=v1, v2=v2, v2_gauss=vg, lam=float(lam),
                v2_asym=float((v2a[i1] + v2a[j1]) / amp) if amp > 0 else 0.0,
                v2_dev=float(np.sqrt(((v2a - vga) ** 2).mean()) / max(np.abs(vga).max(), 1e-30)))


# ---------------------------------------------------------------- S6 orientation

def hessian(g):
    hxx = np.zeros_like(g); hyy = np.zeros_like(g); hxy = np.zeros_like(g)
    hxx[1:-1, 1:-1] = g[1:-1, 2:] - 2 * g[1:-1, 1:-1] + g[1:-1, :-2]
    hyy[1:-1, 1:-1] = g[2:, 1:-1] - 2 * g[1:-1, 1:-1] + g[:-2, 1:-1]
    hxy[1:-1, 1:-1] = (g[2:, 2:] - g[2:, :-2] - g[:-2, 2:] + g[:-2, :-2]) / 4
    return hxx, hyy, hxy


def label8(m):
    lab, n = ndimage.label(m, structure=np.ones((3, 3), int))
    return lab, n


def orientation(a, mask=None, sigma=2.0, ref_deg=0.0, k=1.0):
    """S6: Hessian ridges of smoothed ln N and their angle to a reference.

    Ridge pixels: interior, smallest eigenvalue < -k std, and above the
    median. theta is the ridge direction (eigenvector of the larger
    eigenvalue) from the x axis, mod 180, relative to ref_deg.
    xi = (n_par - n_perp) / (n_par + n_perp) with par |theta| < 22.5 and
    perp |theta| > 67.5 (Soler+2013 sign: +1 parallel).
    """
    g = smooth(log_field(a, mask), sigma)
    hxx, hyy, hxy = hessian(g)
    root = np.sqrt(((hxx - hyy) / 2) ** 2 + hxy ** 2)
    l1 = (hxx + hyy) / 2 - root
    inner = np.zeros(g.shape, bool)
    inner[1:-1, 1:-1] = True
    thr = k * l1[inner].std()
    ridge = inner & (l1 < -thr) & (g > np.median(g[inner]))
    th = 0.5 * np.arctan2(2 * hxy, hxx - hyy) - np.radians(ref_deg)
    th = (th + np.pi / 2) % np.pi - np.pi / 2
    t = th[ridge]
    n = t.size
    par = int((np.abs(t) < np.pi / 8).sum())
    perp = int((np.abs(t) > 3 * np.pi / 8).sum())
    c, s2 = np.cos(2 * t).mean() if n else 0.0, np.sin(2 * t).mean() if n else 0.0
    _, nseg = label8(ridge)
    hist = np.histogram(t, bins=12, range=(-np.pi / 2, np.pi / 2))[0]
    return dict(ridge_frac=n / g.size, xi=(par - perp) / (par + perp) if par + perp else 0.0,
                r2=float(np.hypot(c, s2)), mean_angle_deg=float(np.degrees(0.5 * np.arctan2(s2, c))),
                segments_per_1e4=1e4 * nseg / g.size, mean_segment_px=n / nseg if nseg else 0.0,
                hist=(hist / max(n, 1)).tolist())


# ---------------------------------------------------------------- S8 holes

def holes(a, mask=None, nu=-1.0, sigma=1.0, min_area=4, rim_min=0.5):
    """S8: closed low-column regions with a rim.

    z is smoothed, standardised ln N. Candidates are 4-connected
    components of z < nu that do not touch the border, with area >=
    min_area. The rim is the two-step 4-neighbour dilation outside the
    hole; keep holes whose mean rim z exceeds the mean inside by rim_min.
    dN/dR ∝ R^-a by maximum likelihood above the smallest kept radius.
    """
    z = smooth(log_field(a, mask), sigma)
    z = (z - z.mean()) / z.std()
    lab, n = ndimage.label(z < nu)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    cross = ndimage.generate_binary_structure(2, 1)
    radii, rims, area = [], [], 0
    objs = ndimage.find_objects(lab)
    for i, sl in enumerate(objs, start=1):
        if i in edge or sl is None:
            continue
        y0, y1 = max(sl[0].start - 2, 0), min(sl[0].stop + 2, z.shape[0])
        x0, x1 = max(sl[1].start - 2, 0), min(sl[1].stop + 2, z.shape[1])
        h = lab[y0:y1, x0:x1] == i
        ar = int(h.sum())
        if ar < min_area:
            continue
        ring = ndimage.binary_dilation(h, cross, iterations=2) & ~h
        zz = z[y0:y1, x0:x1]
        rim = float(zz[ring].mean() - zz[h].mean())
        if rim < rim_min:
            continue
        radii.append(np.sqrt(ar / np.pi)); rims.append(rim); area += ar
    r = np.asarray(radii)
    slope = float('nan')
    if r.size >= 5:
        rmin = r.min()
        lsum = np.log(r / rmin).sum()
        slope = float(-(1 + r.size / lsum)) if lsum > 0 else float('nan')
    return dict(count_per_1e4=1e4 * r.size / z.size, porosity=area / z.size,
                median_r_px=float(np.median(r)) if r.size else 0.0,
                rim_contrast=float(np.median(rims)) if rims else 0.0, size_slope=slope, n=int(r.size))


# ---------------------------------------------------------------- S4 scattering

def morlet_bank(shape, J, L=8):
    """Fourier-domain Morlet wavelets (kymatio-like: xi = 3pi/4 2^-j, sigma = 0.8 2^j)."""
    ny, nx = shape
    kx = np.fft.fftfreq(nx) * 2 * np.pi
    ky = np.fft.fftfreq(ny) * 2 * np.pi
    KX, KY = np.meshgrid(kx, ky)
    bank = {}
    for j in range(J):
        sig, xi = 0.8 * 2 ** j, 3 * np.pi / 4 / 2 ** j
        for l in range(L):
            th = np.pi * l / L
            cx, cy = xi * np.cos(th), xi * np.sin(th)
            g = np.exp(-0.5 * sig ** 2 * ((KX - cx) ** 2 + (KY - cy) ** 2))
            g0 = np.exp(-0.5 * sig ** 2 * (KX ** 2 + KY ** 2))
            beta = np.exp(-0.5 * sig ** 2 * (cx ** 2 + cy ** 2))
            bank[j, l] = g - beta * g0
    return bank


def scattering(a, mask=None, J=None, L=8, apodise=True):
    """S4: reduced first and second order scattering coefficients of ln N.

    s1[j] = log2 mean_l <|x * psi_jl|>; s1_aniso[j] = |sum_l S1 e^{2 i theta_l}| / sum_l S1;
    s2[j1, j2] = log2 mean_{l1,l2} <||x * psi_j1l1| * psi_j2l2|> / S1(j1, l1).
    s2_par_perp = log2 of second-order power at l2 = l1 over l2 ⟂ l1, averaged.
    """
    s = log_field(a, mask)
    x = (s - s.mean()) / s.std()
    if apodise:
        x = x * tukey2(x.shape)
    if J is None:
        J = max(2, min(6, int(np.log2(min(x.shape))) - 3))
    bank = morlet_bank(x.shape, J, L)
    X = np.fft.fft2(x)
    S1 = np.zeros((J, L)); U = {}
    for j in range(J):
        for l in range(L):
            u = np.abs(np.fft.ifft2(X * bank[j, l]))
            U[j, l] = np.fft.fft2(u)
            S1[j, l] = u.mean()
    th = np.pi * np.arange(L) / L
    s1 = np.log2(S1.mean(1))
    s1_aniso = np.abs((S1 * np.exp(2j * th)).sum(1)) / S1.sum(1)
    s2 = np.full((J, J), np.nan); pp = []
    for j1 in range(J):
        for j2 in range(j1 + 1, J):
            M = np.zeros((L, L))
            for l1 in range(L):
                for l2 in range(L):
                    M[l1, l2] = np.abs(np.fft.ifft2(U[j1, l1] * bank[j2, l2])).mean() / S1[j1, l1]
            s2[j1, j2] = np.log2(M.mean())
            d = np.array([[M[l1, (l1 + dl) % L] for l1 in range(L)] for dl in range(L)]).mean(1)
            pp.append(np.log2(d[0] / d[L // 2]))
    return dict(J=J, L=L, s1=s1.tolist(), s1_aniso=s1_aniso.tolist(),
                s2=[[None if np.isnan(v) else float(v) for v in row] for row in s2],
                s2_par_perp=float(np.mean(pp)) if pp else 0.0,
                s1_slope=float(np.polyfit(np.arange(J), s1, 1)[0]))


# ---------------------------------------------------------------- S7 feathers

def spacing_stats(positions, period=None):
    """S7: spacings of ridge crossings along a path (pc or px), optionally periodic."""
    p = np.sort(np.asarray(positions, np.float64))
    d = np.diff(p)
    if period is not None and p.size > 1:
        d = np.append(d, p[0] + period - p[-1])
    if d.size == 0:
        return dict(n=int(p.size), median=float('nan'), cv=float('nan'))
    return dict(n=int(p.size), median=float(np.median(d)), mean=float(d.mean()), cv=float(d.std() / d.mean()))


def crossings(profile, thr=0.5):
    """Centres of runs where a 1D ridge-occupancy profile is above thr."""
    on = np.asarray(profile) > thr
    lab, n = ndimage.label(on)
    return [float(np.mean(np.nonzero(lab == i)[0])) for i in range(1, n + 1)]


# ---------------------------------------------------------------- S9 vertical

def vertical_profile(a, z, zmax=None):
    """S9: median column against |z| per row; exponential height and mass beyond 3 h.

    z: coordinate of each row (pc or deg). The fit uses rows with |z| <=
    zmax (default: rows whose median is within 1/e^3 of the peak).
    """
    a = np.asarray(a, np.float64)
    z = np.abs(np.asarray(z, np.float64))
    med = np.median(a, axis=1)
    keep = med > med.max() * np.exp(-3) if zmax is None else z <= zmax
    keep &= med > 0
    h = float('nan')
    if keep.sum() >= 3:
        slope = np.polyfit(z[keep], np.log(med[keep]), 1)[0]
        h = float(-1 / slope) if slope < 0 else float('inf')
    row = a.sum(1)
    beyond = float(row[z > 3 * h].sum() / row.sum()) if np.isfinite(h) else 0.0
    return dict(h=h, frac_beyond_3h=beyond, z=z.tolist(), median=med.tolist())


def cosecant(a, b_deg):
    """S9 (inside view): fit median tau(|b|) = tau_perp / sin|b| + c, per row."""
    med = np.median(np.asarray(a, np.float64), axis=1)
    x = 1 / np.sin(np.radians(np.abs(np.asarray(b_deg))))
    A = np.vstack([x, np.ones_like(x)]).T
    (tp, c), *_ = np.linalg.lstsq(A, med, rcond=None)
    pred = A @ np.array([tp, c])
    r2 = 1 - ((med - pred) ** 2).sum() / max(((med - med.mean()) ** 2).sum(), 1e-30)
    return dict(tau_perp=float(tp), offset=float(c), r2=float(r2))


def detrend_rows(a):
    """Divide each row by its median, removing the latitude or height gradient."""
    a = np.asarray(a, np.float64)
    med = np.median(a, axis=1, keepdims=True)
    return a / np.where(med > 0, med, 1.0)


# ---------------------------------------------------------------- S10-S12

def islands(a, z_thr=1.5, sigma=1.0, min_area=4):
    """S10: clouds as 8-connected islands above z_thr in smoothed ln N.

    Mass is the summed column. Slope of dN/dM ∝ M^-beta by maximum
    likelihood above the median mass.
    """
    a = np.asarray(a, np.float64)
    z = smooth(log_field(a), sigma)
    z = (z - z.mean()) / z.std()
    lab, n = label8(z > z_thr)
    if n == 0:
        return dict(n=0, beta=float('nan'), size_px_median=0.0)
    idx = np.arange(1, n + 1)
    area = ndimage.sum_labels(np.ones_like(a), lab, idx)
    mass = ndimage.sum_labels(a, lab, idx)
    m = mass[area >= min_area]
    beta = float('nan')
    if m.size >= 5:
        mm = m[m >= np.median(m)]
        beta = float(1 + mm.size / np.log(mm / mm.min()).sum())
    return dict(n=int(m.size), beta=beta, size_px_median=float(np.median(area[area >= min_area])) if m.size else 0.0)


def scale_correlation(a, b, scales=(1, 2, 4, 8, 16)):
    """S11: Pearson correlation of ln a and ln b smoothed at each scale (px)."""
    la, lb = log_field(a), log_field(b)
    out = []
    for s in scales:
        x, y = smooth(la, s).ravel(), smooth(lb, s).ravel()
        out.append(float(np.corrcoef(x, y)[0, 1]))
    return dict(scales=list(scales), corr=out)


def contrast(a, arm, inter):
    """S12: mean column in the arm mask over the interarm mask."""
    a = np.asarray(a, np.float64)
    return float(a[arm].mean() / a[inter].mean())


# ---------------------------------------------------------------- S13 control

def phase_randomise(a, rng):
    """Same |FFT| of ln N with random phases; exponentiated, same mean."""
    s = log_field(a)
    F = np.fft.fft2(s - s.mean())
    ph = np.angle(np.fft.fft2(rng.standard_normal(s.shape)))
    r = np.real(np.fft.ifft2(np.abs(F) * np.exp(1j * ph)))
    r = r * s.std() / r.std()
    out = np.exp(r)
    return out / out.mean() * np.asarray(a, np.float64).mean()


# ---------------------------------------------------------------- S vector

def s_vector(a, mask=None, ref_deg=0.0, scattering_on=True, apodise=True):
    """Scalar summary used for comparison and ranking (one flat dict)."""
    a = np.asarray(a, np.float64)
    v = {}
    v.update({f'S1.{k}': x for k, x in pdf_stats(a, mask).items()})
    v.update({f'S2.{k}': x for k, x in power_stats(a, mask, apodise=apodise).items()})
    d = delta_variance(a, mask)
    v['S3.slope'] = d['slope']; v['S3.peak_lag'] = d['peak_lag']
    m = minkowski(a, mask)
    v['S5.v2_asym'] = m['v2_asym']; v['S5.v2_dev'] = m['v2_dev']
    v['S5.v1_at_0'] = m['v1'][list(m['nu']).index(0.0)]
    o = orientation(a, mask, ref_deg=ref_deg)
    for k in ('ridge_frac', 'xi', 'r2', 'segments_per_1e4', 'mean_segment_px'):
        v[f'S6.{k}'] = o[k]
    h = holes(a, mask)
    for k in ('count_per_1e4', 'porosity', 'median_r_px', 'rim_contrast', 'size_slope'):
        v[f'S8.{k}'] = h[k]
    i = islands(a)
    v['S10.beta'] = i['beta']; v['S10.n_per_1e4'] = 1e4 * i['n'] / a.size
    if scattering_on:
        w = scattering(a, mask, apodise=apodise)
        v['S4.s1_slope'] = w['s1_slope']; v['S4.s2_par_perp'] = w['s2_par_perp']
        v['S4.s1_aniso_mean'] = float(np.mean(w['s1_aniso']))
        s2 = [x for row in w['s2'] for x in row if x is not None]
        v['S4.s2_mean'] = float(np.mean(s2)) if s2 else float('nan')
    return v


def to_jsonable(x):
    if isinstance(x, dict):
        return {k: to_jsonable(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [to_jsonable(v) for v in x]
    if isinstance(x, (np.floating, float)):
        return None if not np.isfinite(x) else round(float(x), 6)
    if isinstance(x, np.integer):
        return int(x)
    return x


def to_jsonable_exact(x):
    """Like to_jsonable, without rounding (parity fixtures)."""
    if isinstance(x, dict):
        return {k: to_jsonable_exact(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [to_jsonable_exact(v) for v in x]
    if isinstance(x, (np.floating, float)):
        return None if not np.isfinite(x) else float(x)
    if isinstance(x, (np.integer, np.bool_)):
        return int(x)
    return x
