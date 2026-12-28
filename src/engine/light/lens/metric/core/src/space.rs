//! source: metrics study spacetimes.py (G = c = 1, lengths in M)
//! A metric is a kind and 28 numbers P. Kinds below 20 are round about an axis: seven functions of radius and cos(theta). P[0] = c folds a second sheet into the chart r = rho - c / rho;
//! P[1] = s slices time: 0 as Boyer and Lindquist, -1 regular where one falls in, +1 regular where a backward ray from outside runs. Kinds from 20 on are given in x, y, z and time.
use crate::dual::{c as k, D};
use std::f64::consts::PI;
pub const PD: usize = 0; pub const REGULAR: usize = 1; pub const SEN: usize = 2; pub const JOHANNSEN: usize = 3; pub const JP: usize = 4; pub const KRZ: usize = 5; pub const QUASIKERR: usize = 6;
pub const STATIC: usize = 7;
pub const MELVIN: usize = 8;
pub const WORMHOLE: usize = 9;
pub const WEAK: usize = 20;
pub const KERRSCHILD: usize = 21;
pub const VAIDYA: usize = 22;
pub const BINARY: usize = 23;
pub const MP: usize = 24;
pub const JNW: usize = 0; pub const HALO: usize = 1; pub const GRAVASTAR: usize = 2; pub const STAR: usize = 3;
pub type P = [f64; 28]; pub type Seven = [D; 7];
pub struct Metric { pub kind: usize, pub p: P, pub tab: Vec<[f64; 5]>, pub flat: bool }

#[allow(clippy::too_many_arguments)]
fn sep(s: f64, f: D, w: D, dl: D, a5: D, y: D, s2: D, xi: f64, pt: D, sig: D) -> Seven {
    let v = 1. / sig; let q5 = a5.sqrt(); let mut ctt = y * y * s2 / pt * v; let mut ctp = -y * xi / pt * v; let mut cpp = (xi * xi - pt * pt) / (pt * s2) * v;
    if s == 0. { let q = v / dl; ctt = ctt - f * f * q; ctp = ctp + f * w * q; cpp = cpp - w * w * q; }
    [ctt, ctp, cpp, a5 * dl * v, s * q5 * f * v, -s * q5 * w * v, pt * v]
}
fn cov_in(gtt: D, gtp: D, gpp: D, grr: D, gth: D, s2: D) -> Seven { let d = gtt * gpp - gtp * gtp * s2; [gpp / d, gtp / d, (gtt / d - 1. / gth) / s2, 1. / grr, k(0.), k(0.), 1. / gth] }
fn hermite(tab: &[[f64; 5]], x: D, j: usize) -> D {
    let n = tab.len();
    let h = tab[1][0] - tab[0][0];
    let i = ((x.re / h) as i64).clamp(0, n as i64 - 2) as usize;
    let t = (x - tab[i][0]) / h;
    let (a, b, da, db) = (tab[i][j], tab[i + 1][j], h * tab[i][j + 2], h * tab[i + 1][j + 2]);
    a + t * (da + t * (3. * (b - a) - 2. * da - db + t * (2. * (a - b) + da + db)))
}
fn static_ab(p: &P, r: D, tab: &[[f64; 5]]) -> (D, D, D) {
    let sub = p[2] as usize; let m = p[3];
    if sub == JNW { let g = p[4]; let w = 1. - 2. * m / g / r; let f = w.powf(g); return (f, f, r * r * w.powf(1. - g)); }
    if sub == HALO {
        let (mh, a0) = (p[4], p[5]); let xi = 2. * a0 - mh + 4. * m; let q = (mh / xi).sqrt(); let w = 1. - 2. * m / r; let y = -PI * q + 2. * q * ((r + a0 - mh) / (mh * xi).sqrt()).atan();
        let mr = m + mh * r * r / ((a0 + r) * (a0 + r)) * w * w; return (w * y.exp(), 1. - 2. * mr / r, r * r);
    }
    if sub == GRAVASTAR { let rs = p[4]; let f = if r.re > rs { 1. - 2. * m / r } else { 1. - 2. * m * r * r / rs.powi(3) }; return (f, f, r * r); }
    if sub == STAR {
      let rs = p[4];
      if r.re > rs {
        let f = 1. - 2. * m / r;
        return (f, f, r * r);
      }
      let b = 1. - 2. * m * r * r / rs.powi(3);
      let q = 1.5 * (1. - 2. * m / rs).sqrt() - 0.5 * b.sqrt();
      return (q * q, b, r * r);
    }
    if r.re < p[4] { return (hermite(tab, r, 1).exp(), 1. - 2. * r * r * hermite(tab, r, 2), r * r); }
    let f = 1. - 2. * m / r; (f, f, r * r)
}
fn wormhole_r(p: &P, l: D) -> D {
    let (b, a, m) = (p[2], p[3], p[4]); if m == 0. { return (l * l + b * b).sqrt(); } if l.re.abs() <= a { return k(b); }
    let x = 2. * ((if l.re > 0. { l } else { -l }) - a) / (PI * m); b + m * (x * x.atan() - 0.5 * (1. + x * x).ln())
}
// source: Hamiltonian 2H = C0 E² + 2 C1 E L + C2 L² + C3 q² + 2 q (C4 E + C5 L) + C6 |x cross p|²
pub fn coef(me: &Metric, rho: D, z: D, sg: f64) -> Seven {
    let p = &me.p; let (cc, s) = (p[0], p[1]); let r = if cc != 0. { rho - cc / rho } else { rho }; let mut s2 = 1. - z * z; if s2.re.abs() < 1e-24 { s2 = s2 + 1e-24; } let one = k(1.);
    let mut o = match me.kind {
        PD => {
            let (a, l, xi) = (p[7], p[8], p[11]);
            let dl = p[2] + r * (p[3] + r * (p[4] + r * (p[5] + r * p[6])));
            let pt = 1. - z * (p[9] + z * p[10]);
            let om = 1. - (p[13] + p[12] * z) * r;
            let w = l + a * z;
            let al = a + sg * l;
            sep(s, r * r + al * al, k(a * xi), dl, one, if l != 0. { a + 2. * l * sg / (1. + sg * z) } else { k(a) }, s2, xi, pt, (r * r + w * w) / (om * om))
        }
        REGULAR => {
          let (m, a, g) = (p[2], p[3], p[4]);
          let r3 = r * r * r;
          let mr = if p[5] == 0. {
            m * r3 / (r * r + g * g).powf(1.5)
          } else {
            m * r3 / (r3 + 2. * m * g * g)
          };
          sep(s, r * r + a * a, k(a), r * r - 2. * mr * r + a * a, one, k(a), s2, 1., one, r * r + a * a * z * z)
        }
        SEN => { let (m, a) = (p[2], p[3]); let b2 = p[4] * p[4] / m; let w = r * r + b2 * r; sep(s, w + a * a, k(a), w - 2. * m * r + a * a, one, k(a), s2, 1., one, w + a * a * z * z) }
        JOHANNSEN => {
          let (m, a) = (p[2], p[3]);
          let u = m / r;
          sep(s, (r * r + a * a) * (1. + p[4] * u * u * u), a * (1. + p[5] * u * u), r * r - 2. * m * r + a * a, 1. + p[6] * u * u, k(a), s2, 1., one, r * r + a * a * z * z + p[7] * m * m * u)
        }
        JP => {
            let (m, a) = (p[2], p[3]); let sig = r * r + a * a * z * z; let h = p[4] * m.powi(3) * r / (sig * sig); let dl = r * r - 2. * m * r + a * a;
            cov_in(-(1. - 2. * m * r / sig) * (1. + h), -2. * a * m * r / sig * (1. + h), r * r + a * a + 2. * a * a * m * r * s2 / sig + h * a * a * (sig + 2. * m
              * r) * s2 / sig, sig * (1. + h) / (dl + a * a * s2 * h), sig, s2)
        }
        KRZ => {
            let (m, a) = (p[2], p[3]);
            let r0 = m + (m * m - a * a).sqrt();
            let u = r0 / r;
            let sg2 = 1. + a * a * z * z / (r * r);
            let n2 = 1. - 2. * m / r + a * a / (r * r) + p[4] * (1. - u) * u * u * u;
            let w = (2. * m * a / (r * r) + (p[5] + p[6] * z * z) * u * u * u) / sg2; let b = 1. + (p[7] + p[8] * z * z) * u * u; let k2 = 1. + a * a / (r * r) + a * w * s2 / r;
            cov_in(-(n2 - w * w * s2) / k2, -w * r, k2 * r * r, sg2 * b * b / n2, sg2 * r * r, s2)
        }
        QUASIKERR => {
            let (m, a) = (p[2], p[3]); let f = 1. - 2. * m / r; let g = p[4] * (1. - 3. * z * z); let lg = -f.ln();
            let f1 = -5. * (r - m) / (8. * m * r * (r - 2. * m)) * (2. * m * m + 6. * m * r - 3. * r * r) - 15. * r * (r - 2. * m) / (16. * m * m) * lg;
            let f2 = 5. / (8. * m * r) * (2. * m * m - 3. * m * r - 3. * r * r) + 15. / (16. * m * m) * (r * r - 2. * m * m) * lg;
            let o = sep(0., r * r + a * a, k(a), r * r - 2. * m * r + a * a, one, k(a), s2, 1., one, r * r + a * a * z * z);
            [o[0] - g * f1 / f, o[1], o[2], o[3] - g * f1 * f, o[4], o[5], o[6] + g * f2 / (r * r)]
        }
        STATIC => { let (a, b, r2) = static_ab(p, r, &me.tab); let q = k(0.); [if s == 0. { q - 1. / a } else { q }, q, q, b, s * (b / a).sqrt(), q, 1. / r2] }
        MELVIN => {
          let f = 1. - 2. * p[2] / r;
          let q = p[3] * p[3] * r * r / 4.;
          let lam = 1. + q * s2;
          let v = 1. / (lam * lam);
          let z0 = k(0.);
          [if s == 0. {
            -v / f
          } else {
            z0
          }, z0, v / (r * r) * q * (2. + q * s2) * (lam * lam + 1.), f * v, s * v, z0, v / (r * r)]
        }
        _ => { let rr = wormhole_r(p, r); let n = (-p[5] / rr).exp(); let w = 2. * p[6] / (rr * rr * rr); let v = 1. / (n * n); [-v, w * v, -w * w * v, one, k(0.), k(0.), 1. / (rr * rr)] }
    };
    if cc != 0. { let j = 1. / (1. + cc / (rho * rho)); o[3] = o[3] * j * j; o[4] = o[4] * j; o[5] = o[5] * j; }
    o
}
pub fn ks_null(x: D, y: D, z: D, a: f64) -> (D, D, D, D) {
  let b = x * x + y * y + z * z - a * a;
  let r = (0.5 * (b + (b * b + 4. * a * a * z * z).sqrt())).sqrt();
  let q = r * r + a * a;
  (r, (r * x + a * y) / q, (r * y - a * x) / q, z / r)
}
fn binary_orbit(p: &P, t: D) -> (D, D, D) {
    let m = p[2] + p[3]; let d0 = p[6]; let w0 = (m / d0.powi(3)).sqrt(); if p[10] <= 0. { return (k(d0), p[7] + w0 * t, k(w0)); }
    let mut x = 1. - t / p[10]; if x.re < 1e-6 { x = k(1e-6); } let d = d0 * x.powf(0.25); (d, p[7] + w0 * p[10] * 1.6 * (1. - x.powf(0.625)), (m / (d * d * d)).sqrt())
}
fn binary_terms(p: &P, t: D, x: D, y: D, z: D) -> ([D; 3], [[D; 4]; 3]) {
    let (d, ph, w) = binary_orbit(p, t); let (m1, m2) = (p[2], p[3]); let m = m1 + m2; let mut q = 0.; if p[10] > 0. { q = ((4.0 - d.re / m) / 2.).clamp(0., 1.); q = q * q * (3. - 2. * q); }
    let (co, s) = (ph.cos(), ph.sin()); let o = k(0.); let mut f = [o; 3]; let mut l = [[o; 4]; 3];
    for j in 0..3 {
        let (mk, ak, wt, xx, yy, bx, by);
        if j == 2 { if q <= 0. { continue; } mk = p[8]; ak = p[9] * p[8]; wt = q; xx = x; yy = y; bx = o; by = o; }
        else {
          if q >= 1. { continue; }
          mk = if j == 0 {
            m1
          } else {
            m2
          };
          ak = (if j == 0 {
            p[4]
          } else {
            p[5]
          }) * mk;
          wt = 1. - q;
          let r = d * (if j == 0 {
            m2 / m
          } else {
            -m1 / m
          });
          xx = x - r * co;
          yy = y - r * s;
          bx = -r * w * s;
          by = r * w * co;
        }
        let b2 = bx * bx + by * by;
        let ga = 1. / (1. - b2).sqrt();
        let k2 = if b2.re > 1e-14 {
          (ga - 1.) / b2
        } else {
          k(0.5)
        };
        let bd = bx * xx + by * yy;
        let (xr, yr) = (xx + k2 * bd * bx, yy + k2 * bd * by);
        let (r, l1, l2, l3) = ks_null(xr, yr, z, ak);
        let r2 = r * r;
        f[j] = 2. * wt * mk * r2 * r / (r2 * r2 + ak * ak * z * z);
        let bl = bx * l1 + by * l2;
        l[j] = [ga * (1. - bl), l1 + k2 * bl * bx - ga * bx, l2 + k2 * bl * by - ga * by, l3];
    }
    (f, l)
}
fn solve(mut g: [[f64; 4]; 4], mut b: [f64; 4]) -> [f64; 4] {
    for i in (1..4).rev() { for j in 0..i { let q = g[j][i] / g[i][i]; for n in 0..=i { g[j][n] -= q * g[i][n]; } b[j] -= q * b[i]; } }
    let mut u = [0.; 4]; for i in 0..4 { let mut q = b[i]; for n in 0..i { q -= g[i][n] * u[n]; } u[i] = q / g[i][i]; } u
}
fn binary_g(f: &[D; 3], l: &[[D; 4]; 3]) -> [[f64; 4]; 4] {
  let mut g = [[0.; 4]; 4];
  g[0][0] = -1.;
  for i in 1..4 {
    g[i][i] = 1.;
  }
  for j in 0..3 {
    for a in 0..4 {
      for b in 0..4 {
        g[a][b] += f[j].re * l[j][a].re * l[j][b].re;
      }
    }
  }
  g
}
pub fn binary_rhs(p: &P, y: &[f64; 8]) -> [f64; 8] {
    let (f, l) = binary_terms(p, k(y[0]), k(y[1]), k(y[2]), k(y[3])); let u = solve(binary_g(&f, &l), [y[4], y[5], y[6], y[7]]); let mut o = [u[0], u[1], u[2], u[3], 0., 0., 0., 0.];
    for a in 0..4 {
      let mut q = [k(y[0]), k(y[1]), k(y[2]), k(y[3])];
      q[a].im = 1.;
      let (f, l) = binary_terms(p, q[0], q[1], q[2], q[3]);
      let mut h = 0.;
      for j in 0..3 {
        let v = l[j][0] * u[0] + l[j][1] * u[1] + l[j][2] * u[2] + l[j][3] * u[3];
        h += (f[j] * v * v).im;
      }
      o[4 + a] = 0.5 * h;
    }
    o
}
pub fn h2cart(kind: usize, p: &P, q: &[D; 8]) -> D {
    let [t, x, y, z, e, px, py, pz] = *q; let p2 = px * px + py * py + pz * pz;
    match kind {
        KERRSCHILD => {
          let a = p[3];
          let (r, l1, l2, l3) = ks_null(x, y, z, a * p[4]);
          let f = p[2] * r * r * r / (r * r * r * r + a * a * z * z);
          let n = -e * p[4] + l1 * px + l2 * py + l3 * pz;
          p2 - e * e - 2. * f * n * n
        }
        VAIDYA => {
            let r = (x * x + y * y + z * z).sqrt(); let v = t + p[6] * r; let w = (v - p[4]) / p[5]; let f = if w.re > 18. { k(1.) } else if w.re < -18. { k(0.) } else { 1. / (1. + (-2. * w).exp()) };
            let m = p[2] + (p[3] - p[2]) * f; let n = -e * p[6] + (x * px + y * py + z * pz) / r; p2 - e * e - 2. * m / r * n * n
        }
        WEAK | MP => {
            let mut u = k(0.); for i in 0..p[2] as usize { let j = 3 + 4 * i; let (a, b, c) = (x - p[j], y - p[j + 1], z - p[j + 2]); u += p[j + 3] / (a * a + b * b + c * c).sqrt(); }
            if kind == MP { let w = (1. + u) * (1. + u); return p2 / w - e * e * w; } let w = 1. + u / 2.; let g = e * w / (1. - u / 2.); p2 / (w * w * w * w) - g * g
        }
        _ => { let (f, l) = binary_terms(p, t, x, y, z); let v = [e.re, px.re, py.re, pz.re]; let u = solve(binary_g(&f, &l), v); k(v.iter().zip(u).map(|(a, b)| a * b).sum()) }
    }
}
impl Metric {
    pub fn at(&self, rho: D, z: f64, sg: f64) -> Seven { coef(self, rho, k(z), sg) }
    pub fn slice(&self, s: f64) -> Metric { let mut p = self.p; if self.kind < 20 { p[1] = s; } Metric { kind: self.kind, p, tab: self.tab.clone(), flat: self.flat } }
    // source: Boyer and Lindquist metric slicing
    pub fn cov(&self, r: D, z: f64) -> [D; 5] {
      let c = self.at(r, z, 1.);
      let s2 = 1. - z * z;
      let (tt, tp, pp) = (c[0], -c[1], c[2] + c[6] / s2);
      let d = tt * pp - tp * tp;
      [pp / d, -tp / d, tt / d, 1. / c[3], 1. / c[6]]
    }
    pub fn horizons(&self) -> Vec<f64> {
        if self.kind >= 20 || self.kind == WORMHOLE { return vec![]; } let p = &self.p;
        let q = |r: f64| match self.kind { QUASIKERR => r * r - 2. * p[2] * r + p[3] * p[3], PD => p[2] + r * (p[3] + r * (p[4] + r * (p[5] + r * p[6]))), _ => self.at(k(r), 0., 1.)[3].re };
        let (mut lo, hi) = (1e-3f64, 1e4f64); if self.kind == STATIC && p[2] as usize == JNW { lo = lo.max(2. * p[3] / p[4].max(1e-9) * 1.0001); }
        let x = |i: usize| (lo.ln() + (hi / lo).ln() * i as f64 / 5999.).exp(); let y: Vec<f64> = (0..6000).map(|i| q(x(i))).collect(); let mut out = vec![];
        for i in 0..5999 {
          if y[i] * y[i + 1] < 0. {
            let (mut a, mut b) = (x(i), x(i + 1));
            for _ in 0..60 {
              let c = (a + b) / 2.;
              if q(c) * y[i] > 0. {
                a = c
              } else {
                b = c
              }
            }
            out.push((a + b) / 2.);
          }
        }
        out.reverse(); out
    }
}
