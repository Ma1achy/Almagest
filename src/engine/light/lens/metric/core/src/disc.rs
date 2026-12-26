//! What a thin disc needs from any such space-time: round orbits, the innermost stable one, and the light of steady gas without a pull at its inner edge. From the metrics study's orbits.py.
use crate::{dual::{c as k, D}, space::*};
/// The same metric sliced as Boyer and Lindquist, for the questions below.
pub struct Plain<'a> { m: &'a Metric, b: Metric }
impl<'a> Plain<'a> {
    pub fn new(m: &'a Metric) -> Self { Plain { m, b: m.slice(0.) } }
    fn block(&self, r: f64) -> ([f64; 5], [f64; 5]) { let c = self.m.p[0]; let rho = if c != 0. { (r + (r * r + 4. * c).sqrt()) / 2. } else { r }; let j = if c != 0. { 1. + c / (rho * rho) } else { 1. }; let g = self.b.cov(D { re: rho, im: 1. }, 0.); (g.map(|v| v.re), g.map(|v| v.im / j)) }
    /// Rate, u^t, energy and turning of the round orbit; not a number where there is none.
    pub fn circular(&self, r: f64) -> [f64; 4] { let (g, d) = self.block(r); let q = d[1] * d[1] - d[0] * d[2]; if !(q >= 0.) || d[2] == 0. { return [f64::NAN; 4]; } let w = (-d[1] + q.sqrt()) / d[2]; let n = -(g[0] + 2. * g[1] * w + g[2] * w * w); if n <= 0. { return [w, f64::NAN, f64::NAN, f64::NAN]; } let ut = n.powf(-0.5); [w, ut, -(g[0] + g[1] * w) * ut, (g[1] + g[2] * w) * ut] }
    fn outside(&self, mut hi: f64) -> Vec<f64> {
        let m = self.m; let hs = m.horizons(); let mut h: Vec<f64> = hs.iter().copied().filter(|r| *r < hi).collect(); if m.kind == PD && m.p[6] < 0. && !h.is_empty() { hi = hi.min(hs[0] * 0.999); h = hs[1..].to_vec(); }
        let lo = if let Some(r) = h.first() { r * (1. + 1e-6) } else if m.kind == STATIC && m.p[2] as usize == JNW { 2. / m.p[4].max(1e-9) * (1. + 1e-6) } else { 0.02 }; (0..700).map(|i| lo + (hi - lo) * (i as f64 / 699. + 3.7e-10).powi(3)).collect()
    }
    pub fn inner_edge(&self, hi: f64) -> f64 {
        let f = |r: f64| self.circular(r * (1. + 1e-5))[2] - self.circular(r * (1. - 1e-5))[2]; let x = self.outside(hi); let y: Vec<f64> = x.iter().map(|&r| f(r)).collect(); let mut best: Option<f64> = None;
        for i in 0..x.len() - 1 { if y[i].is_finite() && y[i + 1].is_finite() && y[i] * y[i + 1] < 0. { let (mut a, mut b) = (x[i], x[i + 1]); for _ in 0..48 { let c = (a + b) / 2.; if f(c) * y[i].signum() > 0. { a = c } else { b = c } } let v = (a + b) / 2.; if f(v * (1. + 1e-3)) > 0. { best = Some(best.map_or(v, |o| o.max(v))); } } }
        best.unwrap_or_else(|| x.iter().copied().find(|&r| self.circular(r)[2].is_finite()).unwrap_or(0.05).max(0.05))
    }
    pub fn outer_edge(&self, rin: f64, hi: f64) -> f64 { let r = |i: usize| rin * 1.05 + (hi - rin * 1.05) * i as f64 / 399.; let e: Vec<f64> = (0..400).map(|i| self.circular(r(i))[2]).collect(); (0..399).find(|&i| !(e[i + 1] - e[i] > 0.)).map_or(hi, r) }
    /// Rows of r, rate, u^t, flux.
    pub fn table(&self, rin: f64, rout: f64, n: usize) -> Vec<[f64; 4]> {
        let r: Vec<f64> = (0..n).map(|i| rin * 1.0001 + (rout - rin) * (i as f64 / (n - 1) as f64).powi(2)).collect(); let o: Vec<[f64; 4]> = r.iter().map(|&v| self.circular(v)).collect(); let w: Vec<f64> = o.iter().map(|q| q[0]).collect(); let l: Vec<f64> = o.iter().map(|q| q[3]).collect();
        let (dw, dl) = (slope(&w, &r), slope(&l, &r)); let y: Vec<f64> = o.iter().map(|q| q[2] - q[0] * q[3]).collect(); let mut sum = 0.; let mut out = vec![];
        for i in 0..n { if i > 0 { sum += (y[i] * dl[i] + y[i - 1] * dl[i - 1]) / 2. * (r[i] - r[i - 1]); } let g = self.block(r[i]).0; let det = ((g[1] * g[1] - g[0] * g[2]) * g[3]).abs().sqrt(); let f = -dw[i] / det / (y[i] * y[i]) * sum; out.push([r[i], w[i], o[i][1], if f.is_finite() { f.max(0.) } else { 0. }]); } out
    }
    /// Matter held at rest, for a space without orbits.
    pub fn still(&self, rin: f64, rout: f64, n: usize) -> Vec<[f64; 4]> { let c = self.m.p[0]; (0..n).map(|i| { let r = rin * 1.0001 + (rout - rin) * (i as f64 / (n - 1) as f64).powi(2); [r, 0., (-self.b.cov(k((r + (r * r + 4. * c).sqrt()) / 2.), 0.)[0].re).powf(-0.5), 1.5 / r.powi(3) * (1. - (rin / r).sqrt())] }).collect() }
}
/// Slopes of the second order on uneven steps, ends too (numpy.gradient, edge_order 2).
fn slope(y: &[f64], x: &[f64]) -> Vec<f64> {
    let n = x.len(); (0..n).map(|i| {
        if i == 0 { let (a, b) = (x[1] - x[0], x[2] - x[1]); return -(2. * a + b) / (a * (a + b)) * y[0] + (a + b) / (a * b) * y[1] - a / (b * (a + b)) * y[2]; }
        if i == n - 1 { let (a, b) = (x[n - 2] - x[n - 3], x[n - 1] - x[n - 2]); return b / (a * (a + b)) * y[n - 3] - (b + a) / (a * b) * y[n - 2] + (2. * b + a) / (b * (a + b)) * y[n - 1]; }
        let (a, b) = (x[i] - x[i - 1], x[i + 1] - x[i]); -b / (a * (a + b)) * y[i - 1] + (b - a) / (a * b) * y[i] + a / (b * (a + b)) * y[i + 1]
    }).collect()
}
/// A ball of a field without a surface or a horizon, solved by shooting on the field's rate (boson_star). Units: its mass is 1.
pub fn boson_star(phi0: f64) -> Metric {
    use std::f64::consts::PI; let rhs = |r: f64, y: [f64; 4], w2: f64| { let [la, m, f, g] = y; let b = if r > 0. { 1. - 2. * m / r } else { 1. }; let a = la.exp(); let rho = 0.5 * ((w2 / a + 1.) * f * f + b * g * g); let pr = 0.5 * ((w2 / a - 1.) * f * f + b * g * g); let dm = 4. * PI * r * r * rho; let da = 2. * (m + 4. * PI * r.powi(3) * pr) / (r * r * b); let db = -2. * dm / r + 2. * m / (r * r); [da, dm, g, -(2. / r + 0.5 * da + 0.5 * db / b) * g + (1. - w2 / a) / b * f] };
    let (h, n) = (0.01, 6000); let add = |y: [f64; 4], q: [f64; 4], s: f64| [y[0] + s * q[0], y[1] + s * q[1], y[2] + s * q[2], y[3] + s * q[3]];
    let shoot = |w2: f64, out: &mut Vec<[f64; 5]>| { let mut r = 1e-6f64; let mut y = [0., 4. * PI / 3. * r.powi(3) * 0.5 * (w2 + 1.) * phi0 * phi0, phi0, 0.]; out.clear();
        for i in 0..n { out.push([r, y[0], y[1], y[2], y[3]]); let a = rhs(r, y, w2); let b = rhs(r + h / 2., add(y, a, h / 2.), w2); let c = rhs(r + h / 2., add(y, b, h / 2.), w2); let d = rhs(r + h, add(y, c, h), w2); for j in 0..4 { y[j] += h / 6. * (a[j] + 2. * b[j] + 2. * c[j] + d[j]); } r += h; if y[2] < 0. { return (-1, i); } if y[2] > phi0 * 1.001 || y[3] > 0. { return (1, i); } } (0, n) };
    let mut o = vec![]; let mut hi = 1.; while shoot(hi, &mut o).0 > 0 { hi *= 1.05; } let mut lo = hi / 1.05; for _ in 0..200 { let c = (lo + hi) / 2.; if c == lo || c == hi { break; } if shoot(c, &mut o).0 < 0 { hi = c } else { lo = c } }
    let q = (shoot(lo, &mut o).1 as f64 * 0.9) as usize; let least = (0..q).min_by(|&a, &b| o[a][3].abs().total_cmp(&o[b][3].abs())).unwrap_or(20).max(20); o.truncate(least); let l = o[least - 1]; let m = l[2]; let shift = (1. - 2. * m / l[0]).ln() - l[1];
    let rr: Vec<f64> = o.iter().map(|v| v[0] / m).collect(); let la: Vec<f64> = o.iter().map(|v| v[1] + shift).collect(); let mut mr: Vec<f64> = o.iter().zip(&rr).map(|(v, r)| v[2] / m / r.powi(3)).collect(); mr[0] = mr[1]; let count = 4001; let top = rr[rr.len() - 1]; let g: Vec<f64> = (0..count).map(|i| top * i as f64 / (count - 1) as f64).collect();
    let read = |v: &[f64]| -> Vec<f64> { let mut j = 0; g.iter().map(|&x| { if x <= rr[0] { return v[0]; } while j + 2 < rr.len() && rr[j + 1] < x { j += 1; } let f = ((x - rr[j]) / (rr[j + 1] - rr[j])).min(1.); v[j] + f * (v[j + 1] - v[j]) }).collect() }; let (a, b) = (read(&la), read(&mr)); let (da, db) = (slope(&a, &g), slope(&b, &g));
    let mut p = [0.; 28]; p[2] = 4.; p[3] = 1.; p[4] = top * 0.999; Metric { kind: STATIC, p, tab: (0..count).map(|i| [g[i], a[i], b[i], da[i], db[i]]).collect(), flat: true }
}
