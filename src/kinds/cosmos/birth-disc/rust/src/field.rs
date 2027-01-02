// source: cloud/discs-systems field.py, transfer.py
use crate::noise::disc_value;
use crate::many::AUCM;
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
const SEED: usize = 21;
const SHARP: usize = 23;

#[derive(Default, Clone)]
pub struct Field {
    pub p: Vec<f64>,
    pub gaps: Vec<[f64; 4]>,
}

impl Field {
    fn sheared(&self, r: f64, phi: f64, z: f64, h: f64) -> f64 {
        let lr = r.ln();
        let (mut t, mut amp, mut n, mut m) = (0.0, 0.5, 6.0, 5i64);
        for o in 0..4 {
            t += amp
                * disc_value(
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
        if r < p[RIN] * 0.75 {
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
        // source: OURS, the envelope passes into the cloud that it falls out of, as r^-1.5 without an end; field.py let it end at its own radius
        v * (1.0 / (1.0 + c.powi(10)) + 2e-3)
    }

    pub fn dens(&self, x: f64, y: f64, z: f64) -> (f64, f64) {
        let p = &self.p;
        let r = (x * x + y * y + z * z).sqrt();
        if r < p[RIN] * 0.75 {
            return (0.0, 0.0);
        }
        let mut env = if p[RHOENV] > 0.0 { self.infall(r, z / r) } else { 0.0 };
        if env > 0.0 && p[NOISE] > 0.0 {
            let (mut q, mut e, mut a) = (p[RENV] * 0.45, 0.0, 1.0);
            for o in 0..3 {
                e += a * disc_value(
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
}
