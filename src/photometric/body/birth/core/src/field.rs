//! The discs of cloud/discs-systems that had a renderer of their own: field.py (a disc with gaps and texture, under gas that still falls in) and the tables of transfer.py (cells, columns from the
//! star, warmth of the dust), line by line. Waves, arcs, tipped centres and planets' own discs of field.py are not here: none of the five has one.
use crate::grid::blur1;
use crate::many::{turn, Coarse, Mt, AUCM};
use std::f64::consts::PI;

pub const NP: usize = 40;
const SIG_S: usize = 0; const SIG_L: usize = 1; const RC: usize = 2; const GAM: usize = 3; const RIN: usize = 4; const CAV: usize = 5; const CAVD: usize = 6; const H100: usize = 7; const FLARE: usize = 8; const HL: usize = 9; const RMM: usize = 10;
const RENV: usize = 15; const RHOENV: usize = 16; const CC: usize = 17; const CAVK: usize = 18; const NOISE: usize = 19; const ROUT: usize = 20; const SEED: usize = 21; const SHARP: usize = 23;
/// Its numbers in the order of field.py, and its gaps: radius, width, depth in small and in large grains.
#[derive(Default, Clone)]
pub struct Field { pub p: Vec<f64>, pub gaps: Vec<[f64; 4]> }

fn hash1(i: i64, j: i64, k: i64, s: i64) -> f64 {
    let m = |v: i64| (v as u32).wrapping_mul(1664525).wrapping_add(1013904223); let (mut x, mut y, mut z) = (m(i), m(j), m(k.wrapping_add(s * 7919)));
    x = x.wrapping_add(y.wrapping_mul(z)); y = y.wrapping_add(z.wrapping_mul(x)); z = z.wrapping_add(x.wrapping_mul(y)); x ^= x >> 16; y ^= y >> 16; z ^= z >> 16; x = x.wrapping_add(y.wrapping_mul(z)); x as f64 / 4294967296.0
}
/// Value noise, periodic in v with period `wrap` cells. Mean 0, about +-1.
fn noise(u: f64, v: f64, w: f64, wrap: i64, s: i64) -> f64 {
    let (i, j, k) = (u.floor(), v.floor(), w.floor()); let (a, b, c) = (u - i, v - j, w - k); let e = |a: f64| a * a * a * (a * (a * 6.0 - 15.0) + 10.0); let (a, b, c) = (e(a), e(b), c * c * (3.0 - 2.0 * c));
    let (j0, j1) = ((j as i64).rem_euclid(wrap), (j as i64 + 1).rem_euclid(wrap)); let (i, k) = (i as i64, k as i64); let mut o = 0.0;
    for q in 0..2 { let cw = if q == 1 { c } else { 1.0 - c }; o += cw * ((1.0 - a) * ((1.0 - b) * hash1(i, j0, k + q, s) + b * hash1(i, j1, k + q, s)) + a * ((1.0 - b) * hash1(i + 1, j0, k + q, s) + b * hash1(i + 1, j1, k + q, s))); }
    2.0 * o - 1.0
}
impl Field {
    /// Turbulent texture stretched by shear into trailing arcs about 12 degrees from the circle: four octaves.
    fn sheared(&self, r: f64, phi: f64, z: f64, h: f64) -> f64 {
        let lr = r.ln(); let (mut t, mut amp, mut n, mut m) = (0.0, 0.5, 6.0, 5i64);
        for o in 0..4 { t += amp * noise(lr * n, (phi / (2.0 * PI) + lr * 0.75) * m as f64, z / (2.5 * h * r) * (o + 1) as f64, m, self.p[SEED] as i64 + o); n *= 2.1; m *= 2; amp *= 0.62; }
        t
    }
    /// Small and large columns at r in the disc's own plane.
    fn surface(&self, r: f64) -> (f64, f64) {
        let p = &self.p; if r < p[RIN] * 0.75 || r > p[ROUT] { return (0.0, 0.0); }
        let x = r / p[RC]; let mut s = p[SIG_S] * x.powf(-p[GAM]) * (-x.powf(2.0 - p[GAM])).exp(); let edge = (-(0.9 * p[RIN] / r).powi(24)).exp(); s *= edge;
        let mut l = p[SIG_L] * x.powf(-p[GAM]) * edge / (1.0 + (r / p[RMM]).powf(p[SHARP]));
        if p[CAV] > 0.0 { let c = 1.0 / (1.0 + (-(r / p[CAV] - 1.0) / 0.055).exp()); s *= p[CAVD] + (1.0 - p[CAVD]) * c; l *= c * (1.0 + 1.2 * (-0.5 * ((r / p[CAV] - 1.12) / 0.09).powi(2)).exp()) + 1e-3 * p[CAVD]; }
        for g in &self.gaps { if g[0] <= 0.0 { continue; } let d = (r - g[0]) / g[1]; if d.abs() < 6.0 {
            let q = (-0.5 * (d.abs() / 0.55).powi(3)).exp(); s *= 1.0 - (1.0 - g[2]) * q; l *= 1.0 - (1.0 - g[3]) * q; l *= 1.0 + 0.9 * (1.0 - g[3]) * (-0.5 * ((d - 1.35) / 0.42).powi(2)).exp();
        } }
        (s, l)
    }
    /// Rotating infall (Ulrich 1976) with outflow cavities z = CAVK R^1.5 cut out.
    fn infall(&self, r: f64, mu: f64) -> f64 {
        let p = &self.p; let x = r / p[CC]; let mu = mu.abs(); let mut m0 = 1.0f64;
        for _ in 0..14 {
            let f = m0 * m0 * m0 + (x - 1.0) * m0 - x * mu; let g = 3.0 * m0 * m0 + x - 1.0; if g.abs() < 1e-9 { break; }
            let n = m0 - f / g; if (n - m0).abs() < 1e-7 { m0 = n; break; } m0 = if n < 0.0 { 0.0 } else { n };
        }
        let m0 = m0.max(1e-5).min(1.0); let den = 1.0 + (3.0 * m0 * m0 - 1.0) / x; let v = p[RHOENV] * x.powf(-1.5) / (1.0 + (mu / m0).min(1.0)).sqrt() / den.max(0.08);
        let rr = r * (1.0 - mu * mu).max(0.0).sqrt(); let c = r * mu / (p[CAVK] * rr.powf(1.5) + 1e-9); v * (1.0 / (1.0 + c.powi(10)) + 2e-3) * (-(r / p[RENV]).powi(2)).exp()
    }
    /// Small and large grains at a point, g/cm3.
    pub fn dens(&self, x: f64, y: f64, z: f64) -> (f64, f64) {
        let p = &self.p; let r = (x * x + y * y + z * z).sqrt(); if r < p[RIN] * 0.75 || r > p[ROUT] { return (0.0, 0.0); }
        let mut env = if p[RHOENV] > 0.0 { self.infall(r, z / r) } else { 0.0 };
        if env > 0.0 && p[NOISE] > 0.0 {
            let (mut q, mut e, mut a) = (p[RENV] * 0.45, 0.0, 1.0);
            for o in 0..3 { e += a * noise(x / q + 7.3 * o as f64, y / q + 1.7, z / q + 3.1, 1 << 20, p[SEED] as i64 + 50 + o); q *= 0.47; a *= 0.6; }
            env *= (4.0 * p[NOISE] * e - 0.6 * p[NOISE]).exp();
        }
        let rr = (x * x + y * y).sqrt(); let h = p[H100] * (rr / 100.0).powf(p[FLARE]); if z.abs() > 7.0 * h { return (env, 0.0); }
        let phi = y.atan2(x); let (s, l) = self.surface(rr); let zz = z / h; let mut q = (-0.5 * zz * zz).exp();
        if p[NOISE] > 0.0 && s > 0.0 { q *= (1.0 + p[NOISE] * (0.6 + 0.35 * zz.abs()) * self.sheared(rr, phi, z, h / rr)).max(0.15); }
        let ds = s * q / (2.5066283 * h * AUCM); let hl = h * p[HL]; let dl = if z.abs() < 7.0 * hl { l * (-0.5 * (z / hl).powi(2)).exp() / (2.5066283 * hl * AUCM) } else { 0.0 };
        (ds + env, dl)
    }
    /// Walls in radius and from the pole, refined at the inner edge and at the midplane.
    pub fn walls(&self, nr: usize, nt: usize) -> (Vec<f64>, Vec<f64>) {
        let p = &self.p; let (a, b) = (p[RIN] * 0.75, p[ROUT]); let n1 = nr / 5; let n2 = nr - n1; let two = p[RIN] * 2.0;
        let r = (0..=n1).map(|i| a + (two - a) * (i as f64 / n1 as f64)).chain((1..=n2).map(|i| two * (b / two).powf(i as f64 / n2 as f64))).collect(); (r, self.angles(nt, 0.35, 0.0))
    }
    fn angles(&self, nt: usize, k0: f64, rim: f64) -> Vec<f64> {
        let p = &self.p; let hr = p[H100] * (p[RC] * 0.3 / 100.0).powf(p[FLARE]) / (p[RC] * 0.3); let k = (PI / 2.0 / (k0 * hr)).asinh();
        let mut t: Vec<f64> = (0..=nt).map(|j| PI / 2.0 + k0 * hr * (k * (-1.0 + 2.0 * j as f64 / nt as f64)).sinh()).collect(); t[0] = rim; t[nt] = PI - rim; t
    }
    /// Mean densities of the cells at radius i: from the pole, round, two.
    pub fn fill(&self, r: &[f64], th: &[f64], nf: usize, ns: usize, i: usize) -> Vec<f64> {
        let nt = th.len() - 1; let mut out = Vec::with_capacity(nt * nf * 2); let ph = |k: usize| 2.0 * PI * k as f64 / nf as f64;
        for j in 0..nt { for k in 0..nf {
            let (mut a, mut b) = (0.0, 0.0);
            for q in 0..ns * ns {
                let ra = r[i] + (r[i + 1] - r[i]) * ((q % ns) as f64 + 0.5) / ns as f64; let t = th[j] + (th[j + 1] - th[j]) * ((q / ns) as f64 + 0.5) / ns as f64; let f = ph(k) + (ph(k + 1) - ph(k)) * ((q as f64 * 0.618034) % 1.0);
                let (u, v) = self.dens(ra * t.sin() * f.cos(), ra * t.sin() * f.sin(), ra * t.cos()); a += u; b += v;
            }
            out.push(a / (ns * ns) as f64); out.push(b / (ns * ns) as f64);
        } }
        out
    }
    /// Radii of the table of columns.
    fn ways(&self, n: usize) -> Vec<f64> { let p = &self.p; let (a, two) = (p[RIN] * 0.6, p[RIN] * 2.0); (0..60).map(|i| a + (two - a) * (i as f64 / 59.0)).chain((1..n).map(|i| two * (p[ROUT] / two).powf(i as f64 / (n - 1) as f64))).collect() }
    /// Columns of small and large grains from the star along one direction from the pole, as ln(g/cm2 + 1e-12): by radius, round, two.
    pub fn columns(&self, n: usize, m: usize, nf: usize, seg: usize, j: usize) -> Vec<f32> {
        let r = self.ways(n); let t = self.angles(m, 0.7, 1e-4)[j]; let (st, ct) = (t.sin(), t.cos()); let mut out = vec![0f32; r.len() * nf * 2]; let put = |v: f64| ((v as f32) as f64 + 1e-12).ln() as f32;
        for k in 0..nf {
            let f = 2.0 * PI * k as f64 / nf as f64; let (dx, dy) = (st * f.cos(), st * f.sin()); let (mut a, mut b) = (0.0, 0.0); out[k * 2] = put(0.0); out[k * 2 + 1] = put(0.0);
            for i in 1..r.len() { let d = (r[i] - r[i - 1]) / seg as f64; for q in 0..seg { let e = r[i - 1] + (q as f64 + 0.5) * d; let (u, v) = self.dens(e * dx, e * dy, e * ct); a += u * d; b += v * d; } out[(i * nf + k) * 2] = put(a * AUCM); out[(i * nf + k) * 2 + 1] = put(b * AUCM); }
        }
        out
    }
}

fn planck(nu: f64, t: f64) -> f64 { let x = 6.62607015e-34 / 1.380649e-23 * nu / t; if x > 500.0 { 0.0 } else { 1.4745e-47 * nu * nu * nu / x.exp_m1() } }
fn below(v: &[f64], x: f64) -> usize { v.partition_point(|&a| a < x) }
/// What the warmth of the dust is worked out from: cells, wavelengths' optics, tables by temperature, the star's colours.
pub struct Heat { grid: Coarse, kabs: [Vec<f64>; 2], ksca: [Vec<f64>; 2], g: [Vec<f64>; 2], star: Vec<f64>, t: Vec<f64>, em: [Vec<f64>; 2], cdf: [Vec<Vec<f64>>; 2], lum: f64 }
impl Heat {
    /// `um`: wavelengths; `opt`: k_abs, k_sca, g of small then of large grains for each.
    pub fn new(grid: Coarse, um: &[f64], opt: &[f64], lum: f64, teff: f64) -> Heat {
        let n = um.len(); let nu: Vec<f64> = um.iter().map(|u| 2.99792458e8 * 1e6 / u).collect(); let d: Vec<f64> = (0..n).map(|i| (if i == 0 { nu[1] - nu[0] } else if i == n - 1 { nu[i] - nu[i - 1] } else { (nu[i + 1] - nu[i - 1]) / 2.0 }).abs()).collect();
        let take = |k: usize| [0, 1].map(|p| (0..n).map(|i| opt[i * 6 + p * 3 + k]).collect::<Vec<f64>>()); let (kabs, ksca, g) = (take(0), take(1), take(2));
        let t: Vec<f64> = (0..260).map(|i| 2.7 * (2000f64 / 2.7).powf(i as f64 / 259.0)).collect(); let run = |v: Vec<f64>| { let mut s = 0.0; v.iter().map(|x| { s += x; s }).collect::<Vec<f64>>() };
        let sums = [0, 1].map(|p| t.iter().map(|&t| run((0..n).map(|i| planck(nu[i], t) * kabs[p][i] * d[i]).collect())).collect::<Vec<Vec<f64>>>());
        let em = [0, 1].map(|p: usize| sums[p].iter().map(|c| 4.0 * PI * c[n - 1]).collect::<Vec<f64>>()); let cdf = [0, 1].map(|p: usize| sums[p].iter().map(|c| c.iter().map(|x| x / c[n - 1]).collect()).collect());
        let s = run((0..n).map(|i| planck(nu[i], teff) * d[i]).collect()); let star = s.iter().map(|x| x / s[n - 1]).collect(); Heat { grid, kabs, ksca, g, star, t, em, cdf, lum }
    }
    /// One thread's packets of one round, at the temperatures so far: what each cell took, and how many packets came by.
    pub fn fly(&self, t0: &[f64], packets: usize, seed: u32) -> Vec<f64> {
        let c = &self.grid; let (nr, nt) = (c.nr as i64, c.nt); let nn = self.star.len(); let mut out = vec![0.0; 2 * c.nr * nt]; let mut m = Mt::new(seed);
        for _ in 0..packets {
            let mu = 2.0 * m.f() - 1.0; let s = (1.0 - mu * mu).sqrt(); let f = 2.0 * PI * m.f(); let (mut dx, mut dy, mut dz) = (s * f.cos(), s * f.sin(), mu); let e = c.r[0] * 1.0000001; let (mut x, mut y, mut z) = (e * dx, e * dy, e * dz);
            let mut a = c.locate(x, y, z); let mut u = below(&self.star, m.f()).min(nn - 1); let mut need = -m.f().ln(); let mut hops = 0;
            while hops < 20000 {
                let o = a.0 as usize * nt + a.1; let (es, el) = (c.rho[o * 2] * AUCM, c.rho[o * 2 + 1] * AUCM); let ka = es * self.kabs[0][u] + el * self.kabs[1][u]; let ks = es * self.ksca[0][u] + el * self.ksca[1][u]; let kt = ka + ks;
                let (mut t, b) = c.walk(x, y, z, dx, dy, dz, a); let hit = kt * t >= need; if hit { t = need / kt; }
                out[o] += ka * t; out[c.nr * nt + o] += 1.0; x += t * dx; y += t * dy; z += t * dz;
                if hit {
                    hops += 1;
                    if m.f() * kt < ka {
                        let it = below(&self.t, t0[o]).max(1).min(self.t.len() - 1) - 1; let p = usize::from(!(m.f() * (es * self.em[0][it] + el * self.em[1][it]) < es * self.em[0][it]));
                        u = below(&self.cdf[p][it], m.f()).min(nn - 1); (dx, dy, dz) = turn(dx, dy, dz, 0.0, &mut m);
                    } else { let g = if m.f() * ks < es * self.ksca[0][u] { self.g[0][u] } else { self.g[1][u] }; (dx, dy, dz) = turn(dx, dy, dz, g, &mut m); }
                    need = -m.f().ln();
                } else {
                    need -= kt * t; a = b; if a.0 >= nr { break; }
                    if a.0 < 0 { let bb = x * dx + y * dy + z * dz; let t = -2.0 * bb; x += t * dx; y += t * dy; z += t * dz; let q = 1.0000001 * c.r[0] / (x * x + y * y + z * z).sqrt(); x *= q; y *= q; z *= q; a = c.locate(x, y, z); }
                }
            }
        }
        out
    }
    /// Temperatures after a round, from the added sums of its threads. Below the last well-sampled layer it is constant: a passive disc carries no net flux deep inside.
    pub fn end(&self, flown: &[f64], packets: usize, least: f64) -> Vec<f64> {
        let c = &self.grid; let (nr, nt) = (c.nr, c.nt); let lum = self.lum * 3.828e33 / packets as f64; let mut out = vec![0.0; nr * nt]; let hits = &flown[nr * nt..];
        for i in 0..nr { for j in 0..nt {
            let o = i * nt + j; let v = 2.0 * PI * (c.r[i + 1].powi(3) - c.r[i].powi(3)) / 3.0 * (c.th[j].cos() - c.th[j + 1].cos()) * AUCM.powi(3); let (a, b) = (c.rho[o * 2], c.rho[o * 2 + 1]); if a + b <= 0.0 { continue; }
            let want = flown[o] * lum / v; let l = |m: usize| a * self.em[0][m] + b * self.em[1][m]; let (mut lo, mut hi) = (0, self.t.len() - 1); while hi - lo > 1 { let m = (lo + hi) / 2; if l(m) < want { lo = m; } else { hi = m; } }
            let f = ((want - l(lo)) / (l(hi) - l(lo))).max(0.0).min(1.0); out[o] = self.t[lo] * (self.t[hi] / self.t[lo]).powf(f);
        } }
        for i in 0..nr { let o = i * nt; for j in 1..nt / 2 { if hits[o + j] < 60.0 { out[o + j] = out[o + j - 1]; } if hits[o + nt - 1 - j] < 60.0 { out[o + nt - 1 - j] = out[o + nt - j]; } } }
        for x in &mut out { *x = x.max(least); }
        out
    }
    /// First guess.
    pub fn start(&self) -> Vec<f64> { let c = &self.grid; (0..c.nr).flat_map(|i| { let t = (200.0 * self.lum.powf(0.25) * (c.r[i + 1] * c.r[i]).sqrt().powf(-0.5)).max(10.0).min(1500.0); std::iter::repeat(t).take(c.nt) }).collect() }
}
/// Neighbours' mean in the logarithm, three radii by five latitudes.
pub fn soft(t: &[f64], nr: usize, nt: usize) -> Vec<f32> {
    let at = |i: i64, j: i64| t[i.max(0).min(nr as i64 - 1) as usize * nt + j.max(0).min(nt as i64 - 1) as usize].ln(); let mut out = Vec::with_capacity(nr * nt);
    for i in 0..nr as i64 { for j in 0..nt as i64 { let mut s = 0.0; for a in -1..2 { for b in -2..3 { s += at(i + a, j + b); } } out.push((s / 15.0).exp() as f32); } }
    out
}
/// One band of the light scattered many times, from the added sums of `Coarse::fly`: ln J, and flux over J outward, from the pole, round.
pub fn light(c: &Coarse, flown: &[f64], packets: usize) -> Vec<f32> {
    let (nr, nt, nf) = (c.nr, c.nt, c.nf); let mut o = vec![vec![0.0; nr * nt * nf]; 4];
    for i in 0..nr { for j in 0..nt {
        let v = (c.r[i + 1].powi(3) - c.r[i].powi(3)) / 3.0 * (c.th[j].cos() - c.th[j + 1].cos()) * (2.0 * PI / nf as f64) * packets as f64;
        for k in 0..nf { let a = (i * nt + j) * nf + k; let b = (i * nt + j) * nf + (k + nf - 1) % nf; let q = |n: usize| if nf > 1 { 0.5 * (flown[a * 4 + n] + flown[b * 4 + n]) / v } else { flown[a * 4 + n] / v }; let jj = q(0).max(1e-30); o[0][a] = jj.ln(); for n in 1..4 { o[n][a] = q(n) / jj; } }
    } }
    if nf > 1 { for t in &mut o { blur1(t, 1, nr, nt * nf, 1.0, false); blur1(t, nr, nt, nf, 1.0, false); blur1(t, nr * nt, nf, 1, 1.2, true); } }
    (0..nr * nt * nf).flat_map(|a| [o[0][a] as f32, o[1][a] as f32, o[2][a] as f32, o[3][a] as f32]).collect()
}
/// The cells as `Coarse` has them.
pub fn cells(f: &Field, nr: usize, nt: usize, nf: usize, rho: Vec<f64>) -> Coarse { let (r, th) = f.walls(nr, nt); Coarse::of(r, th, nf, rho) }
