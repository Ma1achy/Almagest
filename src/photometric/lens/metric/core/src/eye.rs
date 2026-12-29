//! The eye: where it stands, how it moves, the rays it sends; and where rays of each space-time end. From trace.py (options, inverse_at, azimuth_offset, tetrad, launch, place).
use crate::{dual::{c as k, D}, space::*, trace::{hamiltonian, Opt}};
pub type M4 = [[f64; 4]; 4]; pub type V4 = [f64; 4];
#[derive(Clone, Copy, PartialEq)] pub enum Frame { Static, Carried, Circular, Fall }
pub struct Eye { pub x: [f64; 3], pub t: f64, pub u: V4, pub b: [V4; 3], pub g: M4 }

pub fn options(m: &Metric, tol: f64, sky: Option<f64>, disc: [f64; 2], hits: usize, steps: usize, surface: [f64; 2]) -> Opt {
    let p = &m.p; let mut sky = sky.unwrap_or(if m.flat { 1e5 } else { 60. }); let mut h = m.horizons(); let mut excess = 0.; let bound = m.kind == PD && p[6] < 0.;
    if bound && !m.flat { if let Some(r) = h.first() { sky = sky.min(0.98 * r); } } if bound && !h.is_empty() { h.remove(0); }
    let spun = |a: f64| 1. + (1. - a * a).max(0.).sqrt();
    let capture = if m.kind == QUASIKERR { 2.2 } else if !h.is_empty() && p[1] < 0. { excess = 3e3; 0.01 } else if m.kind == JP || m.kind == KRZ { 1.01 * h.first().copied().unwrap_or(0.).max(spun(p[3])) } else if let Some(r) = h.first() { r * if p[1] > 0. { 0.98 } else { 1.0005 } }
        else if m.kind == KERRSCHILD { spun(p[3]) * 0.95 } else if m.kind == VAIDYA { excess = 300.; 0.5 * p[2].min(p[3]) } else if m.kind == BINARY || m.kind == MP || m.kind == WEAK { excess = 60.; 0. }
        else if m.kind == STATIC && p[2] as usize == JNW { 2. / p[4] * 1.0005 } else if m.kind == STATIC || m.kind == WORMHOLE { 0. } else if p[0] == 0. { 0.02 } else { 0. };
    Opt { tol, capture, sky, disc, steps, surface, first: 0.02, excess, hits }
}
fn inverse_at(m: &Metric, x: [f64; 3], t: f64) -> M4 {
    let f = |p: V4| hamiltonian(m, &[t, x[0], x[1], x[2], p[0], p[1], p[2], p[3]], 1.); let e = |i: usize| { let mut v = [0.; 4]; v[i] = 1.; v }; let d: Vec<f64> = (0..4).map(|i| f(e(i))).collect(); let mut g = [[0.; 4]; 4];
    for i in 0..4 { g[i][i] = d[i]; for j in 0..i { let mut v = e(i); v[j] += 1.; g[i][j] = (f(v) - d[i] - d[j]) / 2.; g[j][i] = g[i][j]; } } g
}
fn invert(m: &M4) -> M4 {
    let mut a = *m; let mut o = [[0.; 4]; 4]; for i in 0..4 { o[i][i] = 1.; }
    for c in 0..4 { let p = (c..4).max_by(|&i, &j| a[i][c].abs().total_cmp(&a[j][c].abs())).unwrap(); a.swap(c, p); o.swap(c, p); let q = a[c][c]; for j in 0..4 { a[c][j] /= q; o[c][j] /= q; } for i in 0..4 { if i != c { let q = a[i][c]; for j in 0..4 { a[i][j] -= q * a[c][j]; o[i][j] -= q * o[c][j]; } } } } o
}
pub fn times(g: &M4, v: &V4) -> V4 { let mut o = [0.; 4]; for i in 0..4 { for j in 0..4 { o[i] += g[i][j] * v[j]; } } o }
pub fn dot4(a: &V4, b: &V4) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] }
fn on(a: &V4, b: &V4, k: f64) -> V4 { [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2], a[3] + k * b[3]] }
/// phi in this slicing less that of Boyer and Lindquist: keeps the sky in line between slicings. Gauss's rule of 80 points, as the old program's.
pub fn azimuth_offset(m: &Metric, rho: f64) -> f64 {
    if m.kind >= 20 || m.p[1] == 0. || !m.flat || m.horizons().iter().any(|&h| rho <= h) { return 0.; } let n = 80; let mut all = 0.;
    for i in 0..n {
        let mut x = (std::f64::consts::PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos(); let mut d = 1.;
        for _ in 0..100 { let (mut a, mut b) = (1., x); for j in 2..=n { let c = ((2 * j - 1) as f64 * x * b - (j - 1) as f64 * a) / j as f64; a = b; b = c; } d = n as f64 * (x * b - a) / (x * x - 1.); let s = b / d; x -= s; if s.abs() < 1e-15 { break; } }
        let w = 2. / ((1. - x * x) * d * d); let u = (x + 1.) / 2. / rho; let c = m.at(k(1. / u), 0., 1.); all -= w / 2. / rho * (c[5] / c[3]).re / (u * u);
    } all
}
/// Place in the chart of the event at (r, theta, phi) of Boyer and Lindquist.
pub fn place(m: &Metric, r: f64, th: f64, phi: f64) -> [f64; 3] {
    let c = if m.kind < 20 { m.p[0] } else { 0. }; let s = th.sin();
    if m.kind == KERRSCHILD { let (a, sg) = (m.p[3], m.p[4]); let q = (1. - a * a).sqrt(); let ps = phi + if a != 0. { sg * a / (2. * q) * ((r - 1. - q) / (r - 1. + q)).ln() } else { 0. }; return [(r * ps.cos() - sg * a * ps.sin()) * s, (r * ps.sin() + sg * a * ps.cos()) * s, r * th.cos()]; }
    let rho = (r + (r * r + 4. * c).sqrt()) / 2.; let ph = phi + azimuth_offset(m, rho); [rho * s * ph.cos(), rho * s * ph.sin(), rho * th.cos()]
}
impl Eye {
    /// Axes along growing r, theta and phi. None: nobody can stand so there. `boost`: more speed along those axes, of light's.
    pub fn new(m: &Metric, x: [f64; 3], t: f64, frame: Frame, omega: f64, energy: f64, boost: [f64; 3]) -> Option<Eye> {
        let gi = inverse_at(m, x, t); let g = invert(&gi); let r = (x[0] * x[0] + x[1] * x[1] + x[2] * x[2]).sqrt(); let n = x.map(|v| v / r); let s = n[0].hypot(n[1]);
        let dr = if m.kind == KERRSCHILD { let d = |i: usize| { let q = |j: usize| D { re: x[j], im: if i == j { 1. } else { 0. } }; ks_null(q(0), q(1), q(2), m.p[3]).0.im }; [d(0), d(1), d(2)] } else { n };
        let er = times(&gi, &[0., dr[0], dr[1], dr[2]]); let (ph, th) = if s > 1e-12 { ([0., -x[1], x[0], 0.], [0., n[2] * n[0] / s, n[2] * n[1] / s, -s]) } else { ([0., 0., 1., 0.], [0., 1., 0., 0.]) }; let tt = [1., 0., 0., 0.]; let dot = |a: &V4, b: &V4| dot4(a, &times(&g, b)); let mut u;
        if frame == Frame::Fall {
            let p = [-energy, 0., 0., 0.]; let q = [0., n[0], n[1], n[2]]; let (a, b, c) = (dot4(&q, &times(&gi, &q)), 2. * dot4(&p, &times(&gi, &q)), dot4(&p, &times(&gi, &p)) + 1.); let rt = (b * b - 4. * a * c).max(0.).sqrt(); let mut best: Option<V4> = None; let along = |v: &V4| v[1] * n[0] + v[2] * n[1] + v[3] * n[2];
            for sn in [1., -1.] { let q0 = if a.abs() > 1e-12 { (-b + sn * rt) / (2. * a) } else { -c / b }; let v = times(&gi, &on(&p, &q, q0)); if best.map_or(true, |o| along(&v) < along(&o)) { best = Some(v); } } u = best.unwrap();
        } else { let w = if frame == Frame::Carried { -dot(&tt, &ph) / dot(&ph, &ph) } else { omega }; u = on(&tt, &ph, w); let q = -dot(&u, &u); if !(q > 0.) { return None; } u = u.map(|v| v / q.sqrt()); }
        let mut bs: Vec<V4> = vec![]; for v in [er, th, ph] { let mut v = on(&v, &u, dot(&u, &v)); for b in &bs { v = on(&v, b, -dot(b, &v)); } let l = dot(&v, &v).sqrt(); bs.push(v.map(|q| q / l)); } let mut b = [bs[0], bs[1], bs[2]];
        let v2 = boost.iter().map(|v| v * v).sum::<f64>(); if v2 > 0. { let ga = 1. / (1. - v2).sqrt(); let mut along = [0.; 4]; for i in 0..3 { along = on(&along, &b[i], boost[i]); } for i in 0..3 { b[i] = on(&on(&b[i], &u, ga * boost[i]), &along, (ga - 1.) * boost[i] / v2); } u = on(&u, &along, 1.).map(|v| v * ga); }
        Some(Eye { x, t, u, b, g })
    }
    /// The backward ray along d, on the eye's axes.
    pub fn send(&self, d: [f64; 3]) -> [f64; 8] { let mut w = self.u.map(|v| -v); for i in 0..3 { w = on(&w, &self.b[i], d[i]); } let p = times(&self.g, &w); [self.t, self.x[0], self.x[1], self.x[2], p[0], p[1], p[2], p[3]] }
}
