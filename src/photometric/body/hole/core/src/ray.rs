//! One ray through the disc of a hole without spin: the processor's twin of the shader's march, with the gas itself in place of the stored gas.
use crate::light;
use crate::model::{source, Disc};
use std::f64::consts::PI;
type V = [f64; 3];
fn dot(a: V, b: V) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }

/// Four-velocity of the gas (t, r, phi): a circle outside the last stable orbit, free fall inside (hole without spin).
pub fn velocity(r: f64, nz: f64) -> (f64, f64, f64) {
    let s2 = (1.0 - nz * nz).max(1e-12); let rc = r * s2.sqrt(); let (tt, pp) = (-(1.0 - 2.0 / r), r * r * s2);
    if rc >= 6.0 { let om = 1.0 / (rc * rc.sqrt()); let n = -(tt + pp * om * om); if n > 1e-3 { let ut = 1.0 / n.sqrt(); return (ut, 0.0, ut * om); } }
    let (e, l) = ((8.0f64 / 9.0).sqrt(), 12f64.sqrt()); let (ut, up) = (-e / tt, l / pp); let k = -(tt * ut * ut + pp * up * up) - 1.0;
    if k < 0.0 { let om = up / ut; let u = 1.0 / (-(tt + pp * om * om)).max(1e-6).sqrt(); return (u, 0.0, u * om); }
    (ut, -(k * (1.0 - 2.0 / r)).sqrt(), up)
}
/// What a ray brings: light of three channels, and the share let through of what lies behind; 0 for a ray that ends in the hole.
#[derive(Clone, Copy, Default, Debug)]
pub struct Seen { pub light: [f64; 3], pub through: f64 }

/// Longest step out or in, of ln r: a strand is .015 to .03 wide, and longer steps show as stripes at a low angle.
pub const FLAT: f64 = 0.012;
/// Share of a step taken in the skin of the gas before the ray is absorbed; a quarter elsewhere (march.py: K10, K20 and their .25).
pub const SKIN: f64 = 0.12;
/// The study's own step, in heights of the disc, and its most of optical depth in one (jobs/thin.json).
pub const STEP: f64 = 1.4; pub const DEPTH: f64 = 0.7;
/// The pattern is read no finer than this share of the step's length (march.py: .28 st / per).
pub const READ: f64 = 0.28;
/// Bins of ln(g T / T*) for `Eye::spread`: how much sky each shifted temperature covers.
pub const BINS: usize = 128;
pub const BIN0: f64 = -3.6;
pub const BIN: f64 = 0.028;

/// `frozen`: the gas of one moment, turned back by the delay, as the store shows it; else the gas of the moment the light left it. `pixel`: its angle; strands finer than it are left out, their gas is not. 0: all are kept.
pub struct Eye<'a> { pub disc: &'a Disc, pub table: &'a [[f32; 4]], pub time: f64, pub frozen: bool, pub pixel: f64 }
impl Eye<'_> {
    fn colour(&self, lt: f64) -> [f64; 3] { let (a, b) = light::range(); let x = ((lt - a) / (b - a) * (light::ROWS - 1) as f64).clamp(0.0, light::ROWS as f64 - 1.001); let i = x as usize; let f = x - i as f64; [0, 1, 2].map(|k| (self.table[i][k] as f64 * (1.0 - f) + self.table[i + 1][k] as f64 * f).exp()) }
    /// d ln(brightness) / d ln T in the middle channel, over eight rows of the table (march.py `slope`).
    fn slope(&self, lt: f64) -> f64 { if self.table.is_empty() { return 4.0; } let (a, b) = light::range(); let dx = (b - a) / (light::ROWS - 1) as f64; let i = ((lt - a) / dx).clamp(4.0, light::ROWS as f64 - 6.0) as usize; (self.table[i + 4][1] - self.table[i - 4][1]) as f64 / (8.0 * dx) }
    /// `eye`: place of a camera at rest, GM/c^2, disc axes; `d`: unit direction it looks along. `step`: length of a step in heights of the disc.
    pub fn look(&self, eye: V, d: V, step: f64, dtau: f64) -> Seen { self.walk(eye, d, step, dtau, &mut |_, _| {}) }
    /// The same; `each` hears of every bit of light: ln of its temperature as seen, and its share of the ray.
    fn walk(&self, eye: V, d: V, step: f64, dtau: f64, each: &mut dyn FnMut(f64, f64)) -> Seen {
        let disc = self.disc; let r0 = dot(eye, eye).sqrt(); let e1 = eye.map(|x| x / r0); let dr = dot(d, e1); let mut e2 = [0, 1, 2].map(|k| d[k] - dr * e1[k]); let sn = dot(e2, e2).sqrt().max(1e-9); e2 = e2.map(|x| x / sn);
        let lapse = (1.0 - 2.0 / r0).sqrt(); let l = r0 * sn / lapse; let lam = l * (e1[0] * e2[1] - e1[1] * e2[0]); let (mut u, mut v, mut ph, mut t) = (1.0 / r0, -dr / l, 0.0f64, -r0); // v = du/dphi: dr/dlambda = dr (energy at infinity 1)
        let rim = 1.5 * disc.record.rout; let mut o = Seen { through: 1.0, ..Default::default() }; let mut depth = 0.0;
        // The gas is met at a chance place inside each step, never at its end: ends that lie alike in neighbouring rays draw a comb (march.py, disc_march).
        let mut seed = d.iter().fold(0u32, |h, x| (h ^ x.to_bits() as u32 ^ (x.to_bits() >> 32) as u32).wrapping_mul(2246822519).rotate_left(13)); let mut chance = || { seed = seed.wrapping_mul(1664525).wrapping_add(1013904223); ((seed >> 8) & 0xffff) as f64 / 65536.0 };
        let on = |u: f64, v: f64, t: f64, s: f64| {
            let f = |u: f64| u * (3.0 * u - 1.0); let (u1, v1) = (u + 0.5 * s * v, v + 0.5 * s * f(u)); let (u2, v2) = (u + 0.5 * s * v1, v + 0.5 * s * f(u1)); let (u3, v3) = (u + s * v2, v + s * f(u2));
            let (un, vn) = (u + s / 6.0 * (v + 2.0 * v1 + 2.0 * v2 + v3), v + s / 6.0 * (f(u) + 2.0 * f(u1) + 2.0 * f(u2) + f(u3))); let g = |u: f64| 1.0 / (l * u * u * (1.0 - 2.0 * u).max(1e-3));
            (un, vn, t + s / 6.0 * (g(u) + 4.0 * g((u + 0.5 * s * v1).max(1e-6)) + g(un.max(1e-6))))
        };
        let mut first = true;
        for _ in 0..200_000 {
            let r = 1.0 / u; if u > 0.4995 { o.through = 0.0; break; } // nothing shines through the hole
            if (v < 0.0 && r > rim.max(r0)) || u <= 1e-6 || o.through < 1e-6 { break; }
            let at = |ph: f64| [0, 1, 2].map(|k| e1[k] * ph.cos() + e2[k] * ph.sin()); let n = at(ph); let rc = r * (1.0 - n[2] * n[2]).max(1e-9).sqrt(); let h = disc.row(rc.max(disc.horizon * 1.02).ln()).ln_h.exp(); let q = (r * n[2] / h).abs();
            let near = r < rim * 1.02 && r > disc.horizon * 1.02; let gas = near && q < 9.0; let far = if !near { 1e9 } else if gas { step * h * if q < 1.2 || q > 4.5 || depth > 1.0 { 0.25 } else { SKIN } } else { 0.5 * (q - 9.0) * h + 0.2 * h };
            // slope of height with the angle, and a step that keeps the path right
            let dz = (e2[2] * ph.cos() - e1[2] * ph.sin()).abs() * r + (n[2] * v * r * r).abs(); let mut s = (far / dz.max(0.02 * r)).min(0.02).min(0.05 * l * u).min(if gas { FLAT / (v * r).abs().max(1e-6) } else { 1.0 }); // the third: far out the delay grows as 1/u^2 for each radian
            if gas {
                if first { s *= 0.2 + 0.8 * chance(); first = false; }
                let c = chance();
                for _ in 0..9 {
                    let y = s * (0.1 + 0.8 * c); let (us, vs, ts) = on(u, v, t, y); if us > 0.4995 || us <= 1e-6 { break; } let r = 1.0 / us; let n = at(ph + y); let rc = r * (1.0 - n[2] * n[2]).max(1e-9).sqrt(); let lr = rc.max(disc.horizon * 1.02).ln();
                    let az = n[1].atan2(n[0]); let turn = 1.0 / (rc * rc.sqrt() + disc.record.spin); let long = s * (vs * r * r).hypot(r); let foot = (self.pixel * (ts + r0).max(0.0)).max(READ * long) / r; // no finer than the step: thin gas is a few dense lumps, and a long step past them must see their mean (march.py)
                    let (rho, above, o4) = if self.frozen { disc.density(lr, az + ts * turn, r * n[2], self.time, foot) } else { disc.density(lr, az, r * n[2], self.time - ts, foot) };
                    if rho <= 0.0 { break; }
                    let (ut, ur, up) = velocity(r, n[2]); let nu = (ut + lam * up - vs * l * r / (r - 2.0) * ur).max(1e-3); let dt = rho * nu * r * r / l * s;
                    if dt > dtau.min(0.05 + 0.4 * depth) && depth < 4.0 && s > 1e-7 { s *= (0.7 * dtau.min(0.05 + 0.4 * depth) / dt).max(0.3); continue; } // lightly on first touching the gas: edges are where noise shows
                    let shift = (nu * lapse).ln(); let (lt, lb) = source(disc, lr, above, &o4, |lt| self.slope(lt - shift)); let lt = lt - shift; let e = (-dt).exp(); let w = o.through * (1.0 - e) * lb.exp();
                    each(lt, w); if !self.table.is_empty() { let c = self.colour(lt); for i in 0..3 { o.light[i] += w * c[i]; } } o.through *= e; depth += dt; break;
                }
            }
            (u, v, t) = on(u, v, t, s); ph += s;
        }
        o
    }
    /// Light of the whole disc seen from far away at `inc` degrees from its axis, all channels, over pi r_out^2 (n x n rays, closer together near the hole).
    pub fn whole(&self, inc: f64, n: usize) -> [f64; 3] { let mut o = [0.0; 3]; self.far(inc, n, |eye, d, w| { let e = self.look(eye, d, STEP, DEPTH); for k in 0..3 { o[k] += e.light[k] * w; } }); o }
    /// Seen so, the share of pi r_out^2 that each temperature as seen covers, in bins of ln(T / T*): any band's light is the sum of it times the Planck law.
    pub fn spread(&self, inc: f64, n: usize, ln_star: f64) -> Vec<f64> {
        let mut o = vec![0.0; BINS]; self.far(inc, n, |eye, d, w| { self.walk(eye, d, STEP, DEPTH, &mut |lt, share| { let x = ((lt - ln_star - BIN0) / BIN).clamp(0.0, BINS as f64 - 1.001); let i = x as usize; let f = x - i as f64; o[i] += w * share * (1.0 - f); o[i + 1] += w * share * f; }); }); o
    }
    fn far(&self, inc: f64, n: usize, mut each: impl FnMut(V, V, f64)) {
        let (s, c) = inc.to_radians().sin_cos(); let far = 2000.0; let eye = [0.0, -far * s, far * c]; let fwd = [0.0, s, -c]; let up = [0.0, c, s]; let edge = 1.5 * self.disc.record.rout; let (lo, hi) = (3f64.ln(), (edge * 1.05).ln()); let unit = (hi - lo) / n as f64 * 2.0 * PI / n as f64 / (PI * self.disc.record.rout.powi(2));
        for i in 0..n { let b = (lo + (hi - lo) * (i as f64 + 0.5) / n as f64).exp(); for j in 0..n { let a = 2.0 * PI * (j as f64 + (i as f64 * 0.6180339887498949).fract()) / n as f64; let (x, y) = (b * a.cos() / far, b * a.sin() / far); let m = (1.0 + x * x + y * y).sqrt();
            each(eye, [x / m, (fwd[1] + y * up[1]) / m, (fwd[2] + y * up[2]) / m], b * b * unit); } }
    }
}
