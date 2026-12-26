//! One tracer for every space-time: exact equations, adaptive steps of Dormand and Prince. Ported line by line from the metrics study's trace.py. Rays run backwards in time from the eye.
use crate::{dual::{c as k, var}, space::*};
pub const ESCAPED: i32 = 0; pub const CAPTURED: i32 = 1; pub const FARSKY: i32 = 2; pub const SURFACE: i32 = 3; pub const GAVEUP: i32 = 4;
type Y = [f64; 8];
/// y = t, x, y, z, p_t, p_x, p_y, p_z.
pub fn rhs(m: &Metric, y: &Y, sg: f64) -> Y {
    if m.kind == BINARY { return binary_rhs(&m.p, y); }
    let mut o = [0.; 8];
    if m.kind >= 20 { for i in 0..8 { let mut q = y.map(k); q[i].im = 1.; let d = 0.5 * h2cart(m.kind, &m.p, &q).im; if i < 4 { o[4 + i] = -d } else { o[i - 4] = d } } return o; }
    let (x0, x1, x2, p0, p1, p2) = (y[1], y[2], y[3], y[5], y[6], y[7]); let e = -y[4]; let rho = (x0 * x0 + x1 * x1 + x2 * x2).sqrt(); let (n0, n1, n2) = (x0 / rho, x1 / rho, x2 / rho);
    let q = n0 * p0 + n1 * p1 + n2 * p2; let l = x0 * p1 - x1 * p0; let pp = p0 * p0 + p1 * p1 + p2 * p2; let xp = q * rho; let a = coef(m, var(rho), k(n2), sg); let b = coef(m, k(rho), var(n2), sg); let ll = rho * rho * pp - xp * xp;
    let w = [e * e, 2. * e * l, l * l, q * q, 2. * q * e, 2. * q * l, ll]; let (mut hr, mut hz) = (0., 0.); for i in 0..7 { hr += a[i].im * w[i]; hz += b[i].im * w[i]; } hr *= 0.5; hz *= 0.5;
    let [ctt, ctp, cpp, d, s, t, g] = a.map(|v| v.re); let a = d * q + s * e + t * l; let b = ctp * e + cpp * l + q * t; let r2 = rho * rho;
    o[0] = -(ctt * e + ctp * l + q * s); o[1] = a * n0 + g * (r2 * p0 - xp * x0) - b * x1; o[2] = a * n1 + g * (r2 * p1 - xp * x1) + b * x0; o[3] = a * n2 + g * (r2 * p2 - xp * x2); let c = a / rho;
    o[5] = -(hr * n0 - hz * n2 * n0 / rho + c * (p0 - q * n0) + b * p1 + g * (pp * x0 - xp * p0)); o[6] = -(hr * n1 - hz * n2 * n1 / rho + c * (p1 - q * n1) - b * p0 + g * (pp * x1 - xp * p1)); o[7] = -(hr * n2 + hz * (1. - n2 * n2) / rho + c * (p2 - q * n2) + g * (pp * x2 - xp * p2));
    o
}
/// 2H: none for light, -1 for a unit mass.
pub fn hamiltonian(m: &Metric, y: &Y, sg: f64) -> f64 {
    if m.kind >= 20 { return h2cart(m.kind, &m.p, &y.map(k)).re; }
    let (x, p) = ([y[1], y[2], y[3]], [y[5], y[6], y[7]]); let e = -y[4]; let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; let rho = dot(x, x).sqrt(); let q = dot(x, p) / rho; let l = x[0] * p[1] - x[1] * p[0];
    let c = m.at(k(rho), x[2] / rho, sg).map(|v| v.re); let ll = rho * rho * dot(p, p) - (q * rho).powi(2); c[0] * e * e + 2. * c[1] * e * l + c[2] * l * l + c[3] * q * q + 2. * q * (c[4] * e + c[5] * l) + c[6] * ll
}
const A: [[f64; 6]; 6] = [[1. / 5., 0., 0., 0., 0., 0.], [3. / 40., 9. / 40., 0., 0., 0., 0.], [44. / 45., -56. / 15., 32. / 9., 0., 0., 0.], [19372. / 6561., -25360. / 2187., 64448. / 6561., -212. / 729., 0., 0.],
    [9017. / 3168., -355. / 33., 46732. / 5247., 49. / 176., -5103. / 18656., 0.], [35. / 384., 0., 500. / 1113., 125. / 192., -2187. / 6784., 11. / 84.]];
fn dp5(m: &Metric, y: &Y, h: f64, q: &mut [Y; 7], sg: f64) -> (Y, Y) {
    let mut y1 = *y; for s in 0..6 { for i in 0..8 { let mut v = 0.; for j in 0..=s { v += A[s][j] * q[j][i]; } y1[i] = y[i] + h * v; } q[s + 1] = rhs(m, &y1, sg); }
    let mut e = [0.; 8]; for i in 0..8 { e[i] = h * (71. / 57600. * q[0][i] - 71. / 16695. * q[2][i] + 71. / 1920. * q[3][i] - 17253. / 339200. * q[4][i] + 22. / 525. * q[5][i] - 1. / 40. * q[6][i]); } (y1, e)
}
/// To the other half of the axis: t' = t -+ 4 l phi.
fn flip_nut(p: &P, y: &mut Y, sg: f64) { let x2 = y[1] * y[1] + y[2] * y[2]; let c = 4. * p[8] * sg * y[4] / p[11] / x2; let (a, b) = (y[1], y[2]); y[5] -= c * b; y[6] += c * a; y[0] -= 4. * p[8] / p[11] * sg * b.atan2(a); }
#[derive(Clone, Copy, Default)] pub struct Hit { pub rho: f64, pub phi: f64, pub t: f64, pub pt: f64, pub l: f64 }
/// Radii are in the chart's rho. `excess`: how much the momentum may grow before a hole that moves is taken to hold the ray.
#[derive(Clone, Copy)] pub struct Opt { pub tol: f64, pub capture: f64, pub sky: f64, pub disc: [f64; 2], pub steps: usize, pub surface: [f64; 2], pub first: f64, pub excess: f64, pub hits: usize }
pub struct End { pub status: i32, pub y: Y, pub steps: usize, pub sg: f64, pub hits: [Hit; 4], pub nh: usize }
fn len3(a: f64, b: f64, c: f64) -> f64 { (a * a + b * b + c * c).sqrt() }
pub fn ray(m: &Metric, y0: &Y, o: &Opt) -> End {
    let p = &m.p; let mut y = *y0; let mut q = [[0.; 8]; 7]; let mut qh = q; let mut sg = if y[3] >= 0. { 1. } else { -1. }; let nut = m.kind == PD && p[8] != 0.; if nut && sg < 0. { flip_nut(p, &mut y, 1.); }
    q[0] = rhs(m, &y, sg); let mut end = End { status: GAVEUP, y, steps: 0, sg, hits: [Hit::default(); 4], nh: 0 }; let far = if p[0] != 0. { p[0] / o.sky } else { 0. };
    let mut rho = len3(y[1], y[2], y[3]); let mut v = len3(q[0][1], q[0][2], q[0][3]); let mut h = o.first * rho / v; let p0 = y[4].abs(); let pi = (y[4] * y[4] + y[5] * y[5] + y[6] * y[6] + y[7] * y[7]).sqrt(); let mut n = 0;
    macro_rules! done { ($s:expr, $y:expr) => { { end.status = $s; end.y = $y; end.steps = n; end.sg = sg; return end; } } }
    while n < o.steps {
        let (mut y1, e) = dp5(m, &y, h, &mut q, sg); n += 1; let mut r1 = len3(y1[1], y1[2], y1[3]); let sp = o.tol * (p0 + len3(y[5], y[6], y[7])); let sx = o.tol * rho.min(r1); let mut er = 0.;
        for i in 1..8 { if i != 4 { er += (e[i] / if i < 4 { sx } else { sp }).powi(2) } else if m.kind >= 20 { er += (e[i] / sp).powi(2) } } er = (er / 6.).sqrt();
        let fine = er < 1e30; if !fine { h *= 0.2; }
        if !(fine && er <= 1.) { h *= if fine { (0.9 * er.powf(-0.2)).max(0.2) } else { 1. }; if h.abs() * v < 1e-13 * rho { done!(CAPTURED, y) } continue; }
        if end.nh < o.hits && y[3] * y1[3] < 0. && o.disc[1] > 0. {
            let a = h * y[3] / (y[3] - y1[3]); qh[0] = q[0]; let mut hh = a; let mut yh = y; for _ in 0..8 { yh = dp5(m, &y, hh, &mut qh, sg).0; let d = yh[3] / qh[6][3]; hh -= d; if d.abs() < 1e-12 * h.abs() { break; } }
            let rd = yh[1].hypot(yh[2]);
            if o.disc[0] < rd && rd < o.disc[1] { let mut l = yh[1] * yh[6] - yh[2] * yh[5]; if nut && sg < 0. { l -= 4. * p[8] / p[11] * yh[4]; } end.hits[end.nh] = Hit { rho: rd, phi: yh[2].atan2(yh[1]), t: yh[0], pt: yh[4], l }; end.nh += 1; }
        }
        if o.sky < 1e4 && r1 > o.sky && o.sky > rho {
            qh[0] = q[0]; let mut hh = h * (o.sky - rho) / (r1 - rho); let mut yh = y; for _ in 0..6 { yh = dp5(m, &y, hh, &mut qh, sg).0; let r = len3(yh[1], yh[2], yh[3]); let d = (r - o.sky) * r / (qh[6][1] * yh[1] + qh[6][2] * yh[2] + qh[6][3] * yh[3]); hh -= d; if d.abs() < 1e-10 * h.abs() { break; } }
            y1 = yh; q[6] = qh[6]; r1 = o.sky * (1. + 1e-12);
        }
        if o.surface[0] > 0. && r1 < o.surface[0] * (1. + o.surface[1] * (y1[3] / r1).powi(2)) {
            let edge = |z: f64, r: f64| r - o.surface[0] * (1. + o.surface[1] * (z / r).powi(2)); qh[0] = q[0]; let (mut a, mut b, mut fa, mut fb, mut side) = (0., h, edge(y[3], rho), edge(y1[3], r1), 0); let mut yh = y;
            for _ in 0..40 {
                let hh = b - fb * (b - a) / (fb - fa); yh = dp5(m, &y, hh, &mut qh, sg).0; let r2 = len3(yh[1], yh[2], yh[3]); let f = edge(yh[3], r2); if f.abs() < 1e-10 * r2 { break; }
                if f > 0. { a = hh; fa = f; if side == 1 { fb *= 0.5; } side = 1; } else { b = hh; fb = f; if side == -1 { fa *= 0.5; } side = -1; }
            }
            done!(SURFACE, yh)
        }
        y = y1; q[0] = q[6]; rho = r1; v = len3(q[0][1], q[0][2], q[0][3]); let vr = q[0][1] * y[1] + q[0][2] * y[2] + q[0][3] * y[3];
        if rho < o.capture { done!(CAPTURED, y) } if o.surface[0] > 0. && rho < o.surface[0] * (1. + o.surface[1] * (y[3] / rho).powi(2)) { done!(SURFACE, y) } if rho > o.sky && vr > 0. { done!(ESCAPED, y) } if rho < far && vr < 0. { done!(FARSKY, y) }
        if o.excess > 0. && len3(y[5], y[6], y[7]) > o.excess * pi { done!(CAPTURED, y) }
        if nut && y[3] * sg < -0.1 * rho { flip_nut(p, &mut y, sg); sg = -sg; q[0] = rhs(m, &y, sg); }
        h *= (0.9 * (er + 1e-12).powf(-0.2)).max(0.3).min(5.); let lim = 0.5 * rho / v; if h > lim { h = lim; }
    }
    done!(GAVEUP, y)
}
/// Where the light comes from at the end of a ray.
pub fn way(m: &Metric, e: &End) -> [f64; 3] {
    let o = rhs(m, &e.y, e.sg); let mut d = [o[1], o[2], o[3]]; if e.status == FARSKY { let x = [e.y[1], e.y[2], e.y[3]]; let (a, b) = (d[0] * x[0] + d[1] * x[1] + d[2] * x[2], x[0] * x[0] + x[1] * x[1] + x[2] * x[2]); for i in 0..3 { d[i] -= 2. * a / b * x[i]; } }
    let l = len3(d[0], d[1], d[2]); d.map(|v| v / l)
}
