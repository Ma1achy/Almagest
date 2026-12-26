//! One disc: from mass, feeding rate, spin and size to rows by radius (`model.py`, class Disc). Lengths in GM/c^2, times in GM/c^3.
use crate::light::SIGMA;
use crate::swirl::{self, Pattern};
use std::f64::consts::PI;

pub const ROWS: usize = 512;
/// The grid of the skin's law, even in ln r and in ln T from 300 K to 3e8 K (NC and NT of model.py).
pub const LAW_R: usize = 24; pub const LAW_T: usize = 160;
const G: f64 = 6.67430e-8; const C: f64 = 2.99792458e10; const MSUN: f64 = 1.98841e33;
const EDD: f64 = 1.257e38; // erg/s a solar mass, hydrogen
pub fn rg_cm(m: f64) -> f64 { G * MSUN * m / (C * C) }
/// GM/c^3 in seconds.
pub fn unit_s(m: f64) -> f64 { rg_cm(m) / C }

/// What makes a disc. `skin`, `sig`, `sig_t`: (inside, outside) or (mid-plane, high up), as in `model.py`.
#[derive(Clone, Debug)]
pub struct Record {
    pub mass: f64, pub rate: f64, pub spin: f64, pub rout: f64, pub tau: f64, pub height: f64, pub flare: f64, pub stress: f64, pub limb: f64,
    pub skin: [f64; 2], pub sig: [f64; 2], pub sig_t: [f64; 2], pub taper: f64, pub floor: f64, pub hump: f64, pub haze: f64, pub wisps: f64, pub fold: f64,
    pub rim: f64, pub tear: f64, pub soft: f64, pub thin: f64, pub spread: f64, pub sink: f64, pub pattern: Pattern,
    /// How the study marched it (jobs/*.json): a step, in heights of the disc, and the most optical depth in one.
    pub stride: f64, pub most: f64,
}
impl Record {
    /// The drained disc of `cloud/disc-volume-4` (shots.py, HERO), number for number: little gas, seen through.
    pub fn thin() -> Self {
        Record { mass: 4.5e10, rate: 1e-4, spin: 0.0, rout: 26.0, tau: 0.4, height: 0.035, flare: 0.0, stress: 0.02, limb: 0.6, skin: [0.35, 0.5], sig: [1.75, 1.55], sig_t: [0.02, 0.02],
            taper: 0.6, floor: 0.06, hump: 0.02, haze: 1e-3, wisps: 0.55, fold: 0.35, rim: 0.9, tear: 0.35, soft: 0.8, thin: 1.0, spread: 0.0, sink: 0.0, stride: 1.4, most: 0.7,
            pattern: Pattern { spin: 0.0, life: 0.9, cells: 18.0, octaves: 8, slope: 0.15, warp: 0.3, rise: 0.06, tall: 1.2, ridge: 0.45, seed: 1, born: 7.0, rough: 0.55, fine: 0.12, lean: 2.5, wide: 1.0, ease: 0.0, large: 1.0 } }
    }
    /// The standard thin disc of the same study (STATES, opaque): a smooth bright surface with glowing gas above it.
    pub fn opaque() -> Self {
        let u = Self::thin();
        Record { stride: 0.9, most: 0.5, rate: 6e-4, tau: 1500.0, height: 0.03, stress: 0.008, sig: [0.2, 1.4], sig_t: [0.04, 0.04], haze: 8e-3, wisps: 0.85, fold: 0.45, tear: 0.2, floor: 0.0, skin: [0.2, 0.45], pattern: Pattern { slope: 0.35, cells: 14.0, lean: 1.5, ..u.pattern.clone() }, ..u }
    }
    /// The disc a torn star has made, fed by its own stream (cloud/disc-volume-3, jobs/others.json, D-tde): rays here know no spin, so it has none; the study's was .5.
    pub fn torn() -> Self {
        let u = Self::thin();
        Record { stride: 0.9, most: 0.5, mass: 1e6, rate: 0.5, rout: 94.0, tau: 700.0, height: 0.2, flare: 0.1, stress: 0.008, skin: [0.1, 0.42], sig: [0.12, 1.1], sig_t: [0.5, 0.5], floor: 0.0, hump: 0.13, haze: 2e-4, tear: 0.2, soft: 14.0,
            pattern: Pattern { life: 0.5, cells: 6.0, slope: 0.33, warp: 0.45, tall: 1.8, ridge: 0.45, born: 0.8, rough: 0.55, lean: 0.0, ..u.pattern.clone() }, ..u }
    }
    /// The small hot disc of a hole of ten suns (the same, D-hot10-xray).
    pub fn hot() -> Self {
        let u = Self::thin();
        Record { stride: 0.9, most: 0.5, mass: 10.0, rate: 0.1, rout: 66.0, tau: 1500.0, height: 0.18954992, flare: 0.0, stress: 0.008, skin: [0.1, 0.42], sig: [0.12, 1.05], sig_t: [0.5, 0.5], floor: 0.0, hump: 0.12, haze: 5e-4, tear: 0.1, soft: 3.0,
            pattern: Pattern { life: 0.6, cells: 10.0, slope: 0.42, warp: 0.45, tall: 1.8, ridge: 0.6, born: 1.6, rough: 0.55, lean: 0.0, ..u.pattern.clone() }, ..u }
    }
    /// Near the Eddington limit, held up by its own light (STATES, thick).
    pub fn thick() -> Self {
        let u = Self::thin();
        Record { stride: 0.8, most: 0.6, mass: 9e10, rate: 0.4, tau: 300.0, height: 0.2, flare: -0.3, rout: 60.0, taper: 0.35, stress: 0.008, sig: [0.3, 0.7], sig_t: [0.2, 0.2], haze: 1e-2, hump: 0.03, skin: [0.25, 0.35], rim: 0.9, soft: 1.0, tear: 0.05, pattern: Pattern { cells: 14.0, slope: 0.4, born: 4.0, tall: 0.4, lean: 1.0, ..u.pattern.clone() }, ..u }
    }
}

pub fn isco(a: f64) -> f64 {
    if a == 0.0 { return 6.0; }
    let z1 = 1.0 + (1.0 - a * a).cbrt() * ((1.0 + a).cbrt() + (1.0 - a).cbrt()); let z2 = (3.0 * a * a + z1 * z1).sqrt();
    3.0 + z2 - a.signum() * ((3.0 - z1) * (3.0 + z1 + 2.0 * z2)).sqrt()
}
fn root(r: f64, a: f64) -> f64 { (1.0 - 3.0 / r + 2.0 * a * r.powf(-1.5)).sqrt() }
fn omega(r: f64, a: f64) -> f64 { 1.0 / (r.powf(1.5) + a) }
fn energy(r: f64, a: f64) -> f64 { (1.0 - 2.0 / r + a * r.powf(-1.5)) / root(r, a) }
fn angmom(r: f64, a: f64) -> f64 { r.sqrt() * (1.0 - 2.0 * a * r.powf(-1.5) + a * a / (r * r)) / root(r, a) }
pub fn efficiency(a: f64) -> f64 { 1.0 - energy(isco(a), a) }

/// Page and Thorne (1974): flux of one face over Mdot c^2 / (4 pi r r_g^2).
fn shape(r: f64, a: f64) -> f64 {
    let ri = isco(a); if r <= ri { return 0.0; }
    let (x, x0, t) = (r.sqrt(), ri.sqrt(), a.acos()); let q = [2.0 * ((t - PI) / 3.0).cos(), 2.0 * ((t + PI) / 3.0).cos(), -2.0 * (t / 3.0).cos()];
    let mut s = x - x0 - 1.5 * a * (x / x0).ln();
    for i in 0..3 { let (p, q1, q2) = (q[i], q[(i + 1) % 3], q[(i + 2) % 3]); if p.abs() > 1e-12 { s -= 3.0 * (p - a).powi(2) / (p * (p - q1) * (p - q2)) * ((x - p) / (x0 - p)).ln(); } }
    1.5 / (x * x * (x.powi(3) - 3.0 * x + 2.0 * a)) * s
}
fn torque(x: f64, a: f64) -> f64 { 1.5 * x.sqrt() * omega(x, a).powi(2) / (energy(x, a) - omega(x, a) * angmom(x, a)).powi(2) }

/// A layer lit by its own heat: light leaving one face over pi for a source of 1, and for a source that grows with depth.
fn leaves(t0: f64, table: &[(f64, f64)]) -> (f64, f64) {
    let x = ((t0.ln() - 1e-4f64.ln()) / (1e8f64.ln() / 199.0)).clamp(0.0, 198.9999); let i = x as usize; let f = x - i as f64;
    (table[i].0 * (1.0 - f) + table[i + 1].0 * f, table[i].1 * (1.0 - f) + table[i + 1].1 * f)
}
fn leaves_table() -> Vec<(f64, f64)> {
    let gauss = legendre(24);
    (0..200).map(|i| {
        let q = (1e-4f64.ln() + 1e8f64.ln() * i as f64 / 199.0).exp(); let (lo, hi) = ((1e-5 * q.min(1.0)).ln(), q.min(40.0).ln());
        let t: Vec<f64> = std::iter::once(0.0).chain((0..400).map(|k| (lo + (hi - lo) * k as f64 / 399.0).exp())).collect(); let (mut f0, mut f1) = (0.0, 0.0);
        for &(m, a) in &gauss {
            let a = 2.0 * a * m; let v = |t: f64| { let e = (-t / m).exp() + (-(2.0 * q - t) / m).exp(); let k = t.min(6.0); (e, e * k * (1.0 - 0.5 * k / q)) };
            for w in t.windows(2) { let (p, r) = (v(w[0]), v(w[1])); let h = 0.5 * (w[1] - w[0]) * a / m; f0 += h * (p.0 + r.0); f1 += h * (p.1 + r.1); }
        }
        (f0, f1)
    }).collect()
}
/// Places and weights on 0 to 1 (Gauss-Legendre).
fn legendre(n: usize) -> Vec<(f64, f64)> {
    (0..n).map(|i| {
        let mut x = (PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos(); let mut d = 1.0;
        for _ in 0..50 { let (mut p0, mut p1) = (1.0, x); for k in 2..=n { let k = k as f64; (p0, p1) = (p1, ((2.0 * k - 1.0) * x * p1 - (k - 1.0) * p0) / k); } d = n as f64 * (x * p1 - p0) / (x * x - 1.0); let s = p1 / d; x -= s; if s.abs() < 1e-15 { break; } }
        (0.5 * (x + 1.0), 1.0 / ((1.0 - x * x) * d * d))
    }).collect()
}

fn erfc(x: f64) -> f64 {
    if x < 0.0 { return 2.0 - erfc(-x); }
    if x < 2.5 { let (mut s, mut t, mut n) = (x, x, 0.0); loop { n += 1.0; t *= -x * x / n; let d = t / (2.0 * n + 1.0); s += d; if d.abs() < 1e-17 { break; } } return 1.0 - 2.0 / PI.sqrt() * s; }
    let mut f = 0.0; for k in (1..80).rev() { f = 0.5 * k as f64 / (x + f); } (-x * x).exp() / PI.sqrt() / (x + f)
}
/// ln of the gas over that in the mid-plane, p heights up: even inside, a skin outside, steeper again high up.
pub fn lnprof(p: f64, sk: f64) -> f64 { if p < 1.0 { -p * p } else { -1.0 - (p - 1.0) / sk - if p > 2.0 { 0.6 * (p - 2.0).powi(2) } else { 0.0 } } }
/// Gas above p, exactly.
pub fn column(p: f64, sk: f64) -> f64 {
    let q = (p - 2.0).max(0.0); let k = 0.6f64.sqrt(); let c = 1.0 / (2.0 * sk * k); let u = k * q + c;
    let mut t = if u > 5.0 { (-1.0 - 1.0 / sk - q / sk - 0.6 * q * q).exp() / (2.0 * u * k) * (1.0 - 0.5 / (u * u)) } else { (-1.0 - 1.0 / sk + c * c).exp() * (PI / 0.6).sqrt() * 0.5 * erfc(u) };
    if p < 2.0 { t += sk * ((-1.0 - (p - 1.0).max(0.0) / sk).exp() - (-1.0 - 1.0 / sk).exp()); }
    if p < 1.0 { t += 0.5 * PI.sqrt() * (erfc(p) - erfc(1.0)); }
    t
}

/// Speed of the fall in the plane inside the last stable orbit, u^r (Mummery and Balbus 2022).
fn fall(r: f64, a: f64) -> f64 {
    let ri = isco(a); let d = r * r - 2.0 * r + a * a; let (tt, tp, pp, rr) = (-(1.0 - 2.0 / r), -2.0 * a / r, r * r + a * a + 2.0 * a * a / r, r * r / d);
    let s = ri.powf(1.5); let n = (1.0 - 3.0 / ri + 2.0 * a / s).sqrt(); let e = (1.0 - 2.0 / ri + a / s) / n; let l = ri.sqrt() * (1.0 - 2.0 * a / s + a * a / (ri * ri)) / n;
    let q = tt * pp - tp * tp; let (ut, up) = ((-e * pp - l * tp) / q, (e * tp + l * tt) / q); let k = -(tt * ut * ut + 2.0 * tp * ut * up + pp * up * up) - 1.0;
    if k < 0.0 { 0.0 } else { (k / rr).sqrt() }
}

/// Rows by radius, even in ln r.
#[derive(Clone, Copy, Default, Debug)]
pub struct Row { pub ln_t: f64, pub ln_h: f64, pub ln_tau: f64, pub contrast: f64, pub spread_t: f64, pub skin: f64, pub keep: f64, pub extra: f64, pub q0: f64, pub q1: f64 }
/// What the lumps of a pattern do on the mean, sampled once: b, c of `mass_law` and the three numbers of `settle`, over ln r. They do not depend on mass, rate or place.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sampled { pub law: [f64; 2], pub settle: [f64; 3] }
pub struct Disc { pub record: Record, pub ri: f64, pub horizon: f64, pub lr0: f64, pub dlr: f64, pub rows: Vec<Row>, pub ease: f64, pub mass_law: [f64; 2], /** The skin's law on the study's grid: LAW_R radii by LAW_T temperatures. */ pub law: Vec<[f64; 3]> }

fn interp(x: f64, x0: f64, dx: f64, v: &[f64]) -> f64 { let f = ((x - x0) / dx).clamp(0.0, v.len() as f64 - 1.000001); let i = f as usize; let f = f - i as f64; v[i] * (1.0 - f) + v[i + 1] * f }
/// numpy's `interp` in r itself (rows are even in ln r).
fn interp_r(r: f64, rs: &[f64], v: &[f64]) -> f64 { let i = rs.partition_point(|&q| q <= r).clamp(1, rs.len() - 1); let f = ((r - rs[i - 1]) / (rs[i] - rs[i - 1])).clamp(0.0, 1.0); v[i - 1] * (1.0 - f) + v[i] * f }
fn smooth(x: f64) -> f64 { let x = x.clamp(0.0, 1.0); x * x * (3.0 - 2.0 * x) }

impl Disc {
    pub fn new(record: Record, balance: bool) -> Disc {
        let e = record; let (a, ri) = (e.spin, isco(e.spin)); let horizon = 1.0 + (1.0 - a * a).sqrt();
        let (lr0, lr1) = ((horizon * 1.005).ln(), (e.rout * 1.6).ln()); let dlr = (lr1 - lr0) / (ROWS - 1) as f64; let r: Vec<f64> = (0..ROWS).map(|i| (lr0 + dlr * i as f64).exp()).collect();
        let eta = efficiency(a) + e.stress; let md = e.rate * EDD * e.mass / eta;
        let norm = if e.stress > 0.0 { let f = |k: usize| { let x = ri + (1e-7f64.ln() + 1e13f64.ln() * k as f64 / 59999.0).exp(); (x, torque(x, a) * energy(x, a)) }; let mut s = 0.0; let mut p = f(0); for k in 1..60000 { let q = f(k); s += 0.5 * (q.1 + p.1) * (q.0 - p.0); p = q; } s } else { 1.0 };
        let mut t: Vec<f64> = r.iter().map(|&r| { let x = r.max(ri * 1.000001); let s = shape(x, a) + if e.stress > 0.0 { torque(x, a) / norm * e.stress } else { 0.0 }; ((md / (4.0 * PI * x * rg_cm(e.mass).powi(2)) * s).max(1e-300) / SIGMA).powf(0.25) }).collect();
        if e.stress > 0.0 { let edge = interp_r(ri * 1.001, &r, &t); for i in 0..ROWS { if r[i] < ri { t[i] = edge * (r[i] / ri).sqrt(); } } }
        let h: Vec<f64> = r.iter().map(|&r| { let x = e.height * (r.max(ri) / 20.0).powf(e.flare) * if r < ri { (r / ri).sqrt() } else { 1.0 }; let end = if e.sink > 0.0 { e.sink } else { e.rout }; x * r * (1.0 - 0.72 * smooth((r / end - 0.25) / 0.9)) }).collect();
        let mut tau: Vec<f64> = r.iter().map(|&r| e.tau * (r.max(ri) / 20.0).powf(if r > 20.0 { -e.thin } else { -0.25 }) * (1.0 - 0.7 * (-((r - ri) / ri).max(0.0) / 0.35).exp())).collect();
        if e.spread > 0.0 { for i in 0..ROWS { let left = ((10.0 / e.spread).powf(1.75) - (r[i].max(10.0) / e.spread).powf(1.75)).exp(); tau[i] *= left * if r[i] > 20.0 { (r[i] / 20.0).powf(e.thin - 0.25) } else { 1.0 }; t[i] *= left.powf(0.25); } } // heat falls with the column (Lynden-Bell and Pringle 1974)
        let tri = interp_r(ri, &r, &tau); let f = 2.0 * e.rate / eta; for i in 0..ROWS { if r[i] < ri { tau[i] = f / (r[i] * fall(r[i], a) + f / tri); } } // the gas flows in at one rate
        let cut: Vec<f64> = r.iter().zip(&tau).map(|(&r, &t)| t / (1.0 + ((r - e.rout * 1.25) / (e.taper * e.rout) * 4.0).clamp(-50.0, 50.0).exp())).collect();
        let skin: Vec<f64> = r.iter().map(|&r| e.skin[0] + (e.skin[1] - e.skin[0]) * smooth((r - 2.5 * ri) / (0.9 * e.rout))).collect();
        let hh: Vec<f64> = (0..ROWS).map(|i| h[i] / (1.0 + skin[i] * (0.24 * skin[i] * cut[i]).max(1.0).ln())).collect();
        let hr: Vec<f64> = hh.iter().zip(&r).map(|(h, r)| h / r).collect(); let ease = e.pattern.ease * interp((0.6 * e.rout).max(ri).ln(), lr0, dlr, &hr);
        let mut e = e; e.pattern.ease = ease; e.pattern.spin = a;
        let known = if balance { shipped(&e) } else { None }; let mass_law = known.map_or_else(|| fit(&swirl::sample(&e.pattern, 150_000, |o| swirl::lumps(o, e.pattern.ridge))), |k| k.law);
        let v = swirl::sample(&e.pattern, if e.sig_t[0].max(e.sig_t[1]) > 0.05 { 150_000 } else { 4096 }, swirl::heat); let st: Vec<f64> = r.iter().map(|&r| e.sig_t[0] + (e.sig_t[1] - e.sig_t[0]) * ((r / 10.0).ln() / 4f64.ln()).clamp(0.0, 1.0)).collect();
        let most = st.iter().cloned().fold(1e-3, f64::max); let keep: Vec<f64> = (0..24).map(|i| { let x = most * i as f64 / 23.0; (v.iter().map(|v| (4.0 * x * v).exp()).sum::<f64>() / v.len() as f64).ln() / 4.0 }).collect();
        // Gas that falls inside the last stable orbit makes no heat, so it has no balance to keep: it carries in the correction it had there. With its own small depth it came out up to three times too hot, a false bright ring.
        let table = leaves_table();
        let first = tau[r.partition_point(|&r| r < ri)]; // the depth of the first ring outside it, as in model.py
        let rows = (0..ROWS).map(|i| {
            let own = (if r[i] < ri { first } else { tau[i] }).max(1e-4); let (q0, q1) = leaves(own, &table);
            Row { ln_t: t[i].ln(), ln_h: hh[i].ln(), ln_tau: cut[i].max(1e-12).ln(), contrast: if r[i] < ri { 0.7 } else { 1.0 } * e.sig[1], spread_t: st[i], skin: skin[i], keep: interp(st[i], 0.0, most / 23.0, &keep),
                extra: 0.25 / own, q0, q1 }
        }).collect();
        let mut d = Disc { record: e, ri, horizon, lr0, dlr, rows, ease, mass_law, law: vec![] };
        d.law = (0..LAW_R * LAW_T).map(|i| skin_law(&d, lr0 + (lr1 - lr0) * (i / LAW_T) as f64 / (LAW_R - 1) as f64, 300f64.ln() + 1e6f64.ln() * (i % LAW_T) as f64 / (LAW_T - 1) as f64)).collect();
        if balance && d.record.sig[1] > 0.0 { let c = known.map_or_else(|| d.settling(), |k| k.settle); d.settle(c); }
        d
    }
    /// With its own numbers in place of the shipped ones, to compare with another sampling of the same pattern.
    pub fn exact(record: Record, law: [f64; 2]) -> Disc { let mut d = Disc::new(record, false); d.mass_law = law; let c = d.settling(); d.settle(c); d }
    /// Lumps hide part of their own light, so lumpy gas must be hotter to lose its heat: measured ring by ring and given back.
    /// Many moments and few places: steadier than the Python's 6 moments of 256 places, and seven times cheaper.
    pub fn settling(&self) -> [f64; 3] {
        let (lo, hi) = self.span(); let x: Vec<f64> = (0..7).map(|i| lo + (hi - lo) * i as f64 / 6.0).collect();
        let y: Vec<f64> = x.iter().map(|&lr| self.ring(lr, 48, 16, 0.1).ln()).collect(); parabola(&x, &y)
    }
    fn span(&self) -> (f64, f64) { ((self.ri * 1.15).ln(), (0.65 * self.record.rout).max(1.5 * self.ri).ln()) }
    fn settle(&mut self, c: [f64; 3]) {
        let (lo, hi) = self.span();
        for i in 0..ROWS { let l = (self.lr0 + self.dlr * i as f64).clamp(lo, hi); let k = (c[0] + l * (c[1] + l * c[2])).exp(); self.rows[i].q0 *= k; self.rows[i].q1 *= k; }
    }
    /// ln of the temperature that sets this disc's scale: all its temperatures go as (feeding rate / mass)^1/4.
    pub fn ln_star(&self) -> f64 { let e = &self.record; (e.rate * EDD * e.mass / (efficiency(e.spin) + e.stress) / (4.0 * PI * rg_cm(e.mass).powi(2)) / SIGMA).ln() / 4.0 }
    pub fn row(&self, lr: f64) -> Row {
        let x = ((lr - self.lr0) / self.dlr).clamp(0.0, ROWS as f64 - 1.001); let i = x as usize; let f = x - i as f64; let (a, b) = (&self.rows[i], &self.rows[i + 1]); let m = |p: f64, q: f64| p * (1.0 - f) + q * f;
        Row { ln_t: m(a.ln_t, b.ln_t), ln_h: m(a.ln_h, b.ln_h), ln_tau: m(a.ln_tau, b.ln_tau), contrast: m(a.contrast, b.contrast), spread_t: m(a.spread_t, b.spread_t), skin: m(a.skin, b.skin), keep: m(a.keep, b.keep), extra: m(a.extra, b.extra), q0: m(a.q0, b.q0), q1: m(a.q1, b.q1) }
    }
    /// The gas at one place and time: opacity times density for each GM/c^2, depth of gas above it, and the pattern there.
    pub fn density(&self, lr: f64, phi: f64, z: f64, t: f64, foot: f64) -> (f64, f64, [f64; 4]) {
        let e = &self.record; let w = self.row(lr); let hh = w.ln_h.exp(); let a = z.abs() / hh; if a > 9.0 { return (0.0, 0.0, [0.0; 4]); }
        let o = swirl::fields(lr, phi, z * (-lr).exp(), t, &e.pattern, foot); let x = if w.contrast > 0.0 { (e.rout.ln() - lr) / e.rim + e.tear * (o[2] + 0.6 * o[0]) - 0.25 * (a - 0.8).max(0.0) } else { 9.0 }; // a disc without a pattern has no torn rim (march.py)
       
        if x <= 1.0 - (21.9 / e.soft).sqrt() { return (0.0, 0.0, o); }
        let k = if x < 1.0 { (-e.soft * (1.0 - x).powi(2)).exp() } else { 1.0 }; let h = (e.hump * (1.8 - 0.8 * k) * o[2] + 0.07 * o[0]).exp() * (0.55 + 0.45 * k);
        let s = e.sig[0] + (w.contrast * (1.6 - 0.6 * k) - e.sig[0]) * (a / h / 0.9 - 0.2 + (1.0 - k)).clamp(0.0, 1.0);
        let am = e.floor + (1.0 - e.floor) * (s * swirl::lumps(&o, e.pattern.ridge) - s * s * (self.mass_law[0] + self.mass_law[1] * s) * (1.0 - o[3])).exp();
        let p = a / h; if p >= 5.0 { return (0.0, 0.0, o); }
        let shape = lnprof(p, w.skin).exp(); let body = shape * am / h; let mut above = body * h * column(p, w.skin) / shape; let mut thin = 0.0;
        if e.haze > 0.0 && p > 0.8 { // over it a thin magnetised gas, hung in folded sheets
            let w2 = e.fold * e.fold; let m = (1.0 - e.wisps) + e.wisps * (-o[0] * o[0] / w2).exp() * (1.0 + 2.0 / w2).sqrt();
            thin = e.haze * (-3.0 * (p - 1.0) - if p > 2.0 { 1.5 * (p - 2.0).powi(2) } else { 0.0 }).exp() * m * ((p - 0.8) * 5.0).min(1.0) * (1.0 - (p / 4.0).powi(2)).max(0.0).powi(2); above += thin / 3.0;
        }
        let base = w.ln_tau.exp() / (hh * column(0.0, w.skin)) * k; (base * (body + thin), above * base * hh, o)
    }
    /// Light of one ring over the heat made in it, mean of `times` moments (`rings.py`): no bending, no shift.
    pub fn ring(&self, lr: f64, times: usize, n: usize, dq: f64) -> f64 {
        let w = self.row(lr); let h = w.ln_h.exp(); let tm = w.ln_tau.exp(); let bal = (0.4 * w.q0 + 0.6 * w.q1) / 0.8 + w.extra * w.q0; let gauss = legendre(4); let mut sum = 0.0;
        for k in 0..times { let t = 1e5 + 3777.0 * k as f64 * (0.5 * lr).exp(); for j in 0..n {
            let (mut tau, mut q) = (0.0f64, 6.0f64);
            while q > -6.0 && tau < 12.0 {
                q -= dq; let (rho, above, o) = self.density(lr, 2.0 * PI * j as f64 / n as f64, (q + 0.5 * dq) * h, t, 0.002); let d = rho * dq * h; if d <= 0.0 { continue; }
                let s = (4.0 * (w.spread_t * swirl::heat(&o) - w.keep + w.keep * o[3])).exp(); let src = s * (grey(above.min(tm).min(6.0), tm, 0.6) + w.extra * 0.8 / 0.7) / bal;
                for &(m, a) in &gauss { sum += 2.0 * a * m * (-tau / m).exp() * (1.0 - (-d / m).exp()) * src * 0.7 / 0.8; }
                tau += d;
            }
        } }
        sum / (times * n) as f64
    }
    /// What `disc-thin.wgsl` reads by radius: three vec4 a row. Opacity is the grey one; bands with their own opacity are still to come.
    pub fn thin_rows(&self) -> Vec<[f32; 12]> {
        let u = self.record.limb;
        self.rows.iter().map(|w| { let n = ((1.0 - u) * w.q0 + u * w.q1) / (1.0 - u / 3.0) + w.extra * w.q0; [w.ln_t - 0.25 * n.ln(), w.ln_h, w.ln_tau - w.ln_h - column(0.0, w.skin).ln(), u, w.ln_tau, w.skin, w.extra, 0.0, 1.0, 0.0, 0.0, 0.0].map(|v: f64| v as f32) }).collect()
    }
    /// Clocks of the patches at time T, in steps of 2^-32 second (CLOCK.md): age, life, seed now, seed of the life before. Bands -2 to 11, two sets each.
    pub fn clocks(&self, time: i128) -> Vec<[f32; 4]> {
        let p = &self.record.pattern; let unit = unit_s(self.record.mass) * 4294967296.0; let mut o = Vec::with_capacity(28);
        for jj in -2..12i64 { let life = swirl::life(p, jj); let len = (life * unit).round() as i128; for l in 0..2i64 {
            let at = time + (len as f64 * swirl::offset(jj)).round() as i128 + len * l as i128 / 2; let (k, rest) = (at.div_euclid(len), at.rem_euclid(len));
            o.push([(rest as f64 / len as f64 * life) as f32, life as f32, swirl::patch_seed(p, jj, k, l) as f32, swirl::patch_seed(p, jj, k - 1, l) as f32]);
        } }
        o
    }
}
/// The study's own numbers for its three discs (rings.py and swirl.mass_norm of cloud/disc-volume-4). None: the pattern, its strength or the depth it is seen in differ, so they must be sampled.
fn shipped(e: &Record) -> Option<Sampled> {
    let near = |a: f64, b: f64| (a - b).abs() < 1e-9;
    let like = |u: &Record| {
        let (p, q) = (&e.pattern, &u.pattern);
        [(e.spin, u.spin), (e.tau, u.tau), (e.height, u.height), (e.rout, u.rout), (e.flare, u.flare), (e.stress, u.stress), (e.taper, u.taper), (e.floor, u.floor), (e.spread, u.spread), (e.sink, u.sink), (e.hump, u.hump), (e.haze, u.haze), (e.wisps, u.wisps), (e.fold, u.fold), (e.tear, u.tear), (e.soft, u.soft), (e.rim, u.rim), (e.thin, u.thin),
            (p.life, q.life), (p.cells, q.cells), (p.slope, q.slope), (p.warp, q.warp), (p.rise, q.rise), (p.tall, q.tall), (p.ridge, q.ridge), (p.born, q.born), (p.rough, q.rough), (p.fine, q.fine), (p.lean, q.lean), (p.wide, q.wide), (p.large, q.large), (p.ease, q.ease)].iter().all(|&(a, b)| near(a, b))
            && p.octaves == q.octaves && e.sig == u.sig && e.sig_t == u.sig_t && e.skin == u.skin
    };
    [(Record::thin(), THIN), (Record::opaque(), OPAQUE), (Record::thick(), THICK)].into_iter().find(|(u, _)| like(u)).map(|(_, n)| n)
}
const THIN: Sampled = Sampled { law: [0.5522720054088966, 0.136344466268336], settle: [-0.12526965361881667, -0.19154289255126306, 0.0056935054142280145] };
const OPAQUE: Sampled = Sampled { law: [0.5242280660309403, 0.1370646124845581], settle: [-0.2957580977298068, 0.1887893528878797, -0.0029545519852993496] };
const THICK: Sampled = Sampled { law: [0.5889625773887014, 0.11961642368142306], settle: [0.276073342683529, -0.1951024686508498, 0.04376027790313625] };
/// What the skin of the gas makes of a black body of ln T = `lt` at radius e^lr: ln w, ln f, u of w B(fT) (1 - u + u mu) / (1 - u/2) (model.py `law`, engine.py `Table.coeff`).
/// Under 5012 K it fades to a plain black body with u = 0.6 by 3500 K.
pub fn skin_law(d: &Disc, lr: f64, lt: f64) -> [f64; 3] {
    let a = d.record.spin; let r = lr.exp(); let lg = lt / 10f64.ln();
    let g = (omega(r.max(d.ri), a).powi(2) * d.row(lr).ln_h.exp() * C * C / rg_cm(d.record.mass)).log10();
    let y = ((g - 3.0 * (lg - 5.0).max(0.0)).clamp(3.0, 5.0) - 3.0).min(1.9999); let j = y as usize; let y = y - j as f64;
    let x = ((lg - 3.70) / 0.06).clamp(0.0, 54.9999); let i = x as usize; let x = x - i as f64; let t = &crate::skin::SKIN;
    let k = ((lt - 3500f64.ln()) / (5012f64 / 3500.0).ln()).clamp(0.0, 1.0); let v = |n: usize| ((t[i][j][n] * (1.0 - x) + t[i + 1][j][n] * x) * (1.0 - y) + (t[i][j + 1][n] * (1.0 - x) + t[i + 1][j + 1][n] * x) * y) * k;
    [v(0), v(1), v(2) + 0.6 * (1.0 - k)]
}
/// The law read between the points of its grid, as the study and the shader read it (march.py `law`).
pub fn law_at(d: &Disc, lr: f64, lt: f64) -> [f64; 3] {
    let x = ((lr - d.lr0) / (d.dlr * (ROWS - 1) as f64) * (LAW_R - 1) as f64).clamp(0.0, LAW_R as f64 - 1.001); let y = ((lt - 300f64.ln()) / 1e6f64.ln() * (LAW_T - 1) as f64).clamp(0.0, LAW_T as f64 - 1.001);
    let (i, j) = (x as usize, y as usize); let (x, y) = (x - i as f64, y - j as f64); let g = |a: usize, b: usize| d.law[a * LAW_T + b];
    [0, 1, 2].map(|k| (g(i, j)[k] * (1.0 - y) + g(i, j + 1)[k] * y) * (1.0 - x) + (g(i + 1, j)[k] * (1.0 - y) + g(i + 1, j + 1)[k] * y) * x)
}
/// Light of a bit of gas (march.py, disc_march): ln of the temperature its black body is read at, before the shift, and ln of what that light is multiplied by.
/// `above`: depth of gas over it; `o`: the pattern there; `slope`: d ln(brightness) / d ln T of the middle channel at a ln T, for hot spots too small to see.
pub fn source(d: &Disc, lr: f64, above: f64, o: &[f64; 4], slope: impl Fn(f64) -> f64) -> (f64, f64) {
    let w = d.row(lr); let tm = w.ln_tau.exp(); let mut lt = w.ln_t + w.spread_t * swirl::heat(o) - w.keep; lt += 0.25 * slope(lt).min(6.0) * w.keep * o[3];
    let [lw, lf, u] = law_at(d, lr, lt); let b = grey(above.min(tm).min(6.0), tm, u); let fl = (1.0 - u / 3.0) / (1.0 - 0.5 * u);
    let dl = 0.25 * ((1.0 + w.extra * fl / b) / (((1.0 - u) * w.q0 + u * w.q1) / (1.0 - u / 3.0) + w.extra * w.q0)).ln(); // hotter where thin, so that the light leaving a flat layer is the heat made in it
    (lt + dl + lf, lw + b.ln())
}
/// Source at depth t in a grey layer open on both sides, over that of its mean temperature (Hubeny 1990).
pub fn grey(t: f64, t0: f64, u: f64) -> f64 { ((1.0 - u) + u * t * (1.0 - 0.5 * t / t0.max(1e-9))) / (1.0 - 0.5 * u) }

/// b, c in ln(mean of exp(s v)) = b s^2 + c s^3, for s up to 2.
fn fit(v: &[f64]) -> [f64; 2] {
    let (mut a, mut b, mut c, mut p, mut q) = (0.0, 0.0, 0.0, 0.0, 0.0);
    for i in 1..=20 { let s = 0.1 * i as f64; let y = (v.iter().map(|v| (s * v).exp()).sum::<f64>() / v.len() as f64).ln(); let (x, z) = (s * s, s * s * s); a += x * x; b += x * z; c += z * z; p += x * y; q += z * y; }
    let d = a * c - b * b; [(p * c - q * b) / d, (a * q - b * p) / d]
}
fn parabola(x: &[f64], y: &[f64]) -> [f64; 3] {
    let mut m = [[0.0; 4]; 3]; for (&x, &y) in x.iter().zip(y) { let v = [1.0, x, x * x]; for i in 0..3 { for j in 0..3 { m[i][j] += v[i] * v[j]; } m[i][3] += v[i] * y; } }
    for i in 0..3 { let p = (i..3).max_by(|&a, &b| m[a][i].abs().total_cmp(&m[b][i].abs())).unwrap(); m.swap(i, p); for k in 0..3 { if k != i { let f = m[k][i] / m[i][i]; for j in i..4 { m[k][j] -= f * m[i][j]; } } } }
    [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]]
}
