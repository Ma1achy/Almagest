// source: cloud/discs-systems field.py, transfer.py
use crate::grid::blur1;
use crate::many::{turn, Coarse, Mt, AUCM};
use std::f64::consts::PI;

pub const NP: usize = 40;
const SIG_S: usize = 0;
const SIG_L: usize = 1;
const RC: usize = 2;
const GAM: usize = 3;
const RIN: usize = 4;
const CAV: usize = 5;
const CAVD: usize = 6;
const H100: usize = 7;
const FLARE: usize = 8;
const HL: usize = 9;
const RMM: usize = 10;
const RENV: usize = 15;
const RHOENV: usize = 16;
const CC: usize = 17;
const CAVK: usize = 18;
const NOISE: usize = 19;
const ROUT: usize = 20;
const SEED: usize = 21;
const SHARP: usize = 23;

#[derive(Default, Clone)]
pub struct Field {
    pub p: Vec<f64>,
    pub gaps: Vec<[f64; 4]>,
}

fn hash1(i: i64, j: i64, k: i64, s: i64) -> f64 {
    let m = |v: i64| (v as u32).wrapping_mul(1664525).wrapping_add(1013904223);
    let (mut x, mut y, mut z) = (m(i), m(j), m(k.wrapping_add(s * 7919)));
    x = x.wrapping_add(y.wrapping_mul(z));
    y = y.wrapping_add(z.wrapping_mul(x));
    z = z.wrapping_add(x.wrapping_mul(y));
    x ^= x >> 16;
    y ^= y >> 16;
    z ^= z >> 16;
    x = x.wrapping_add(y.wrapping_mul(z));
    x as f64 / 4294967296.0
}
fn noise(u: f64, v: f64, w: f64, wrap: i64, s: i64) -> f64 {
    let (i, j, k) = (u.floor(), v.floor(), w.floor());
    let (a, b, c) = (u - i, v - j, w - k);
    let e = |a: f64| a * a * a * (a * (a * 6.0 - 15.0) + 10.0);
    let (a, b, c) = (e(a), e(b), c * c * (3.0 - 2.0 * c));
    let (j0, j1) = ((j as i64).rem_euclid(wrap), (j as i64 + 1).rem_euclid(wrap));
    let (i, k) = (i as i64, k as i64);
    let mut o = 0.0;
    for q in 0..2 {
        let cw = if q == 1 { c } else { 1.0 - c };
        o += cw
            * ((1.0 - a) * ((1.0 - b) * hash1(i, j0, k + q, s) + b * hash1(i, j1, k + q, s))
                + a * ((1.0 - b) * hash1(i + 1, j0, k + q, s) + b * hash1(i + 1, j1, k + q, s)));
    }
    2.0 * o - 1.0
}
impl Field {
    fn sheared(&self, r: f64, phi: f64, z: f64, h: f64) -> f64 {
        let lr = r.ln();
        let (mut t, mut amp, mut n, mut m) = (0.0, 0.5, 6.0, 5i64);
        for o in 0..4 {
            t += amp
                * noise(
                    lr * n,
                    (phi / (2.0 * PI) + lr * 0.75) * m as f64,
                    z / (2.5 * h * r) * (o + 1) as f64,
                    m,
                    self.p[SEED] as i64 + o,
                );
            n *= 2.1;
            m *= 2;
            amp *= 0.62;
        }
        t
    }
    fn surface(&self, r: f64) -> (f64, f64) {
        let p = &self.p;
        if r < p[RIN] * 0.75 || r > p[ROUT] {
            return (0.0, 0.0);
        }
        let x = r / p[RC];
        let mut s = p[SIG_S] * x.powf(-p[GAM]) * (-x.powf(2.0 - p[GAM])).exp();
        let edge = (-(0.9 * p[RIN] / r).powi(24)).exp();
        s *= edge;
        let mut l = p[SIG_L] * x.powf(-p[GAM]) * edge / (1.0 + (r / p[RMM]).powf(p[SHARP]));
        if p[CAV] > 0.0 {
            let c = 1.0 / (1.0 + (-(r / p[CAV] - 1.0) / 0.055).exp());
            s *= p[CAVD] + (1.0 - p[CAVD]) * c;
            l *= c * (1.0 + 1.2 * (-0.5 * ((r / p[CAV] - 1.12) / 0.09).powi(2)).exp()) + 1e-3 * p[CAVD];
        }
        for g in &self.gaps {
            if g[0] <= 0.0 {
                continue;
            }
            let d = (r - g[0]) / g[1];
            if d.abs() < 6.0 {
                let q = (-0.5 * (d.abs() / 0.55).powi(3)).exp();
                s *= 1.0 - (1.0 - g[2]) * q;
                l *= 1.0 - (1.0 - g[3]) * q;
                l *= 1.0 + 0.9 * (1.0 - g[3]) * (-0.5 * ((d - 1.35) / 0.42).powi(2)).exp();
            }
        }
        (s, l)
    }
    /// Rotating infall (Ulrich 1976) with outflow cavities z = CAVK R^1.5 cut out.
    fn infall(&self, r: f64, mu: f64) -> f64 {
        let p = &self.p;
        let x = r / p[CC];
        let mu = mu.abs();
        let mut m0 = 1.0f64;
        for _ in 0..14 {
            let f = m0 * m0 * m0 + (x - 1.0) * m0 - x * mu;
            let g = 3.0 * m0 * m0 + x - 1.0;
            if g.abs() < 1e-9 {
                break;
            }
            let n = m0 - f / g;
            if (n - m0).abs() < 1e-7 {
                m0 = n;
                break;
            }
            m0 = if n < 0.0 { 0.0 } else { n };
        }
        let m0 = m0.max(1e-5).min(1.0);
        let den = 1.0 + (3.0 * m0 * m0 - 1.0) / x;
        let v = p[RHOENV] * x.powf(-1.5) / (1.0 + (mu / m0).min(1.0)).sqrt() / den.max(0.08);
        let rr = r * (1.0 - mu * mu).max(0.0).sqrt();
        let c = r * mu / (p[CAVK] * rr.powf(1.5) + 1e-9);
        v * (1.0 / (1.0 + c.powi(10)) + 2e-3) * (-(r / p[RENV]).powi(2)).exp()
    }

    pub fn dens(&self, x: f64, y: f64, z: f64) -> (f64, f64) {
        let p = &self.p;
        let r = (x * x + y * y + z * z).sqrt();
        if r < p[RIN] * 0.75 || r > p[ROUT] {
            return (0.0, 0.0);
        }
        let mut env = if p[RHOENV] > 0.0 { self.infall(r, z / r) } else { 0.0 };
        if env > 0.0 && p[NOISE] > 0.0 {
            let (mut q, mut e, mut a) = (p[RENV] * 0.45, 0.0, 1.0);
            for o in 0..3 {
                e += a * noise(
                    x / q + 7.3 * o as f64,
                    y / q + 1.7,
                    z / q + 3.1,
                    1 << 20,
                    p[SEED] as i64 + 50 + o,
                );
                q *= 0.47;
                a *= 0.6;
            }
            env *= (4.0 * p[NOISE] * e - 0.6 * p[NOISE]).exp();
        }
        let rr = (x * x + y * y).sqrt();
        let h = p[H100] * (rr / 100.0).powf(p[FLARE]);
        if z.abs() > 7.0 * h {
            return (env, 0.0);
        }
        let phi = y.atan2(x);
        let (s, l) = self.surface(rr);
        let zz = z / h;
        let mut q = (-0.5 * zz * zz).exp();
        if p[NOISE] > 0.0 && s > 0.0 {
            q *= (1.0 + p[NOISE] * (0.6 + 0.35 * zz.abs()) * self.sheared(rr, phi, z, h / rr)).max(0.15);
        }
        let ds = s * q / (2.5066283 * h * AUCM);
        let hl = h * p[HL];
        let dl = if z.abs() < 7.0 * hl {
            l * (-0.5 * (z / hl).powi(2)).exp() / (2.5066283 * hl * AUCM)
        } else {
            0.0
        };
        (ds + env, dl)
    }
    pub fn walls(&self, nr: usize, nt: usize) -> (Vec<f64>, Vec<f64>) {
        let p = &self.p;
        let (a, b) = (p[RIN] * 0.75, p[ROUT]);
        let n1 = nr / 5;
        let n2 = nr - n1;
        let two = p[RIN] * 2.0;
        let r = (0..=n1)
            .map(|i| a + (two - a) * (i as f64 / n1 as f64))
            .chain((1..=n2).map(|i| two * (b / two).powf(i as f64 / n2 as f64)))
            .collect();
        (r, self.angles(nt, 0.35, 0.0))
    }
    fn angles(&self, nt: usize, k0: f64, rim: f64) -> Vec<f64> {
        let p = &self.p;
        let hr = p[H100] * (p[RC] * 0.3 / 100.0).powf(p[FLARE]) / (p[RC] * 0.3);
        let k = (PI / 2.0 / (k0 * hr)).asinh();
        let mut t: Vec<f64> =
            (0..=nt).map(|j| PI / 2.0 + k0 * hr * (k * (-1.0 + 2.0 * j as f64 / nt as f64)).sinh()).collect();
        t[0] = rim;
        t[nt] = PI - rim;
        t
    }
    pub fn fill(&self, r: &[f64], th: &[f64], nf: usize, ns: usize, i: usize) -> Vec<f64> {
        let nt = th.len() - 1;
        let mut out = Vec::with_capacity(nt * nf * 2);
        let ph = |k: usize| 2.0 * PI * k as f64 / nf as f64;
        for j in 0..nt {
            for k in 0..nf {
                let (mut a, mut b) = (0.0, 0.0);
                for q in 0..ns * ns {
                    let ra = r[i] + (r[i + 1] - r[i]) * ((q % ns) as f64 + 0.5) / ns as f64;
                    let t = th[j] + (th[j + 1] - th[j]) * ((q / ns) as f64 + 0.5) / ns as f64;
                    let f = ph(k) + (ph(k + 1) - ph(k)) * ((q as f64 * 0.618034) % 1.0);
                    let (u, v) = self.dens(ra * t.sin() * f.cos(), ra * t.sin() * f.sin(), ra * t.cos());
                    a += u;
                    b += v;
                }
                out.push(a / (ns * ns) as f64);
                out.push(b / (ns * ns) as f64);
            }
        }
        out
    }
    fn ways(&self, n: usize) -> Vec<f64> {
        let p = &self.p;
        let (a, two) = (p[RIN] * 0.6, p[RIN] * 2.0);
        (0..60)
            .map(|i| a + (two - a) * (i as f64 / 59.0))
            .chain((1..n).map(|i| two * (p[ROUT] / two).powf(i as f64 / (n - 1) as f64)))
            .collect()
    }

    pub fn columns(&self, n: usize, m: usize, nf: usize, seg: usize, j: usize) -> Vec<f32> {
        let r = self.ways(n);
        let t = self.angles(m, 0.7, 1e-4)[j];
        let (st, ct) = (t.sin(), t.cos());
        let mut out = vec![0f32; r.len() * nf * 2];
        let put = |v: f64| ((v as f32) as f64 + 1e-12).ln() as f32;
        for k in 0..nf {
            let f = 2.0 * PI * k as f64 / nf as f64;
            let (dx, dy) = (st * f.cos(), st * f.sin());
            let (mut a, mut b) = (0.0, 0.0);
            out[k * 2] = put(0.0);
            out[k * 2 + 1] = put(0.0);
            for i in 1..r.len() {
                let d = (r[i] - r[i - 1]) / seg as f64;
                for q in 0..seg {
                    let e = r[i - 1] + (q as f64 + 0.5) * d;
                    let (u, v) = self.dens(e * dx, e * dy, e * ct);
                    a += u * d;
                    b += v * d;
                }
                out[(i * nf + k) * 2] = put(a * AUCM);
                out[(i * nf + k) * 2 + 1] = put(b * AUCM);
            }
        }
        out
    }
}

pub fn cells(f: &Field, nr: usize, nt: usize, nf: usize, rho: Vec<f64>) -> Coarse {
    let (r, th) = f.walls(nr, nt);
    Coarse::of(r, th, nf, rho)
}

#[path = "heat.rs"]
mod heat;
pub use heat::Heat;
#[path = "light.rs"]
mod light;
pub use light::light;
pub use light::soft;
