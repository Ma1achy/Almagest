//! cloud/cmb sphere.py and the end of sheets.py: harmonics on Gauss-Legendre rings, the part of the sky that is drawn at random, and reading a map of rings.
use crate::fft::line;
use crate::rng::{Rng, Steps};
use crate::table::Tables;
use std::f64::consts::PI;

/// Nodes (north last, as numpy gives them) and weights.
pub fn leggauss(n: usize) -> (Vec<f64>, Vec<f64>) {
    let (mut x, mut w) = (vec![0.0; n], vec![0.0; n]);
    for i in 0..n {
        let mut z = -(PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos();
        let mut d = 1.0;
        for _ in 0..8 {
            let (mut p0, mut p1) = (1.0, z);
            for l in 2..=n { let l = l as f64; (p0, p1) = (p1, ((2.0 * l - 1.0) * z * p1 - (l - 1.0) * p0) / l); }
            d = n as f64 * (z * p1 - p0) / (z * z - 1.0);
            let step = p1 / d; z -= step;
            if step.abs() < 1e-15 { break; }
        }
        x[i] = z; w[i] = 2.0 / ((1.0 - z * z) * d * d);
    }
    (x, w)
}

/// Numbers of l and m <= l, by m: for m, l = m..=lmax together.
pub struct Alm { pub lmax: usize, pub re: Vec<f64>, pub im: Vec<f64> }
impl Alm {
    pub fn new(lmax: usize) -> Alm { let n = (lmax + 1) * (lmax + 2) / 2; Alm { lmax, re: vec![0.0; n], im: vec![0.0; n] } }
    /// Where (m, m) lies.
    fn at(&self, m: usize) -> usize { m * (2 * self.lmax + 3 - m) / 2 }
}
/// np.random.default_rng(seed) numbers with the power `cl`.
pub fn gaussian(cl: &[f64], seed: u64) -> Alm {
    let n = cl.len();
    let (steps, mut g, mut a) = (Steps::new(), Rng::new(seed), Alm::new(n - 1));
    for part in 0..2 { for l in 0..n { for m in 0..n {
        let v = steps.normal(&mut g);
        if m > l { continue; }
        let at = a.at(m) + l - m;
        let k = cl[l].sqrt() * if m == 0 { if part == 0 { 1.0 } else { 0.0 } } else { std::f64::consts::FRAC_1_SQRT_2 };
        if part == 0 { a.re[at] = v * k } else { a.im[at] = v * k }
    } } }
    a
}

struct Column { a: Vec<f64>, b: Vec<f64>, lg: f64 }
fn column(m: usize, lmax: usize) -> Column {
    let mf = (m * m) as f64;
    let (mut a, mut b) = (vec![0.0; lmax + 2], vec![0.0; lmax + 2]);
    for q in m + 1..=lmax {
        let l = q as f64;
        a[q] = ((4.0 * l * l - 1.0) / (l * l - mf)).sqrt();
        b[q] = if q > m + 1 { (((l - 1.0).powi(2) - mf) / (4.0 * (l - 1.0).powi(2) - 1.0)).sqrt() } else { 0.0 };
    }
    let mut lg = -0.5 * (4.0 * PI).ln();
    for q in 1..=m { lg += 0.5 * ((2 * q + 1) as f64 / (2.0 * q as f64)).ln(); }
    Column { a, b, lg }
}
/// Calls `f(l, value)` for the normalised polynomials of one m on one ring. A scaled recurrence, so nothing is lost to small numbers.
#[inline(always)]
fn polynomials(c: &Column, m: usize, lmax: usize, mu: f64, mut f: impl FnMut(usize, f64)) {
    let (mut p0, mut p1, mut sc) = (0.0, 1.0, c.lg + m as f64 * 0.5 * (1.0 - mu * mu).ln());
    let mut e = if sc > -400.0 { sc.exp() } else { 0.0 };
    for q in m..=lmax {
        if q > m {
            let p2 = c.a[q] * (mu * p1 - c.b[q] * p0);
            p0 = p1; p1 = p2;
            if p1.abs() > 1e100 { p0 *= 1e-100; p1 *= 1e-100; sc += 230.25850929940458; e = if sc > -400.0 { sc.exp() } else { 0.0 }; }
        }
        if e != 0.0 { f(q, p1 * e); }
    }
}
/// The map of `alm` on some rings, nlon points each. `turned`: its slope along the ring in place of itself; `down`: its slope with the angle from the pole.
pub fn synthesise(alm: &Alm, mu: &[f64], nlon: usize) -> Vec<f64> {
    let (lmax, rows) = (alm.lmax, mu.len());
    let mut fr = vec![0.0; rows * (lmax + 1)];
    let mut fi = fr.clone();
    for m in 0..=lmax {
        let (c, o) = (column(m, lmax), alm.at(m));
        for i in 0..rows {
            let (mut r, mut j) = (0.0, 0.0);
            polynomials(&c, m, lmax, mu[i], |l, v| { r += alm.re[o + l - m] * v; j += alm.im[o + l - m] * v; });
            fr[i * (lmax + 1) + m] = r; fi[i * (lmax + 1) + m] = j;
        }
    }
    let mut out = vec![0.0; rows * nlon];
    for i in 0..rows {
        let (mut re, mut im) = (vec![0.0; nlon], vec![0.0; nlon]);
        for m in 0..=lmax {
            let (r, j) = (fr[i * (lmax + 1) + m], fi[i * (lmax + 1) + m]);
            if m == 0 { re[0] += r; } else { re[m] += r; im[m] += j; re[nlon - m] += r; im[nlon - m] -= j; }
        }
        line(&mut re, &mut im, true);
        out[i * nlon..(i + 1) * nlon].copy_from_slice(&re);
    }
    out
}
pub fn analyse(map: &[f64], mu: &[f64], w: &[f64], lmax: usize) -> Alm {
    let (nlat, mut a) = (mu.len(), Alm::new(lmax));
    let nlon = map.len() / nlat;
    let (mut fr, mut fi) = (vec![0.0; nlat * (lmax + 1)], vec![0.0; nlat * (lmax + 1)]);
    for i in 0..nlat {
        let (mut re, mut im) = (map[i * nlon..(i + 1) * nlon].to_vec(), vec![0.0; nlon]);
        line(&mut re, &mut im, false);
        for m in 0..=lmax { let k = 2.0 * PI / nlon as f64 * w[i]; fr[i * (lmax + 1) + m] = re[m] * k; fi[i * (lmax + 1) + m] = im[m] * k; }
    }
    for m in 0..=lmax {
        let (c, o) = (column(m, lmax), a.at(m));
        for i in 0..nlat {
            let (r, j) = (fr[i * (lmax + 1) + m], fi[i * (lmax + 1) + m]);
            polynomials(&c, m, lmax, mu[i], |l, v| { a.re[o + l - m] += r * v; a.im[o + l - m] += j * v; });
        }
    }
    a
}
/// a_lm of the temperature that noise bands 0..=5 do not hold (sky.py random_rest).
pub fn rest(t: &Tables, seed: u64) -> Alm { gaussian(&t.get("restTT").v, seed) }

/// A map of rings read between its points, by cubic splines (scipy's map_coordinates, order 3).
pub struct Rings { q: usize, rows: usize, cols: usize, c: Vec<f64>, col0: isize, row0: isize }
const POLE: f64 = -0.2679491924311227;
fn prefilter(v: &mut [f64], n: usize, stride: usize) {
    let at = |i: usize| i * stride;
    for i in 0..n { v[at(i)] *= 6.0; }
    let far = n.min(40);
    let mut s = 0.0; let mut z = 1.0;
    for i in 0..far { s += z * v[at(i)]; z *= POLE; }
    v[0] = s;
    for i in 1..n { v[at(i)] += POLE * v[at(i - 1)]; }
    v[at(n - 1)] = POLE / (POLE * POLE - 1.0) * (v[at(n - 1)] + POLE * v[at(n - 2)]);
    for i in (0..n - 1).rev() { v[at(i)] = POLE * (v[at(i + 1)] - v[at(i)]); }
}
impl Rings {
    /// `v`: rows x cols points whose first is row `row0`, column `col0` of the whole map.
    pub fn new(mut v: Vec<f64>, rows: usize, cols: usize, row0: isize, col0: isize) -> Rings {
        for i in 0..rows { prefilter(&mut v[i * cols..(i + 1) * cols], cols, 1); }
        for j in 0..cols { prefilter(&mut v[j..], rows, cols); }
        Rings { q: 0, rows, cols, c: v, row0, col0 }
    }
    /// At a row and column of the whole map; the column may be any turn of it.
    pub fn read(&self, row: f64, col: f64, nlon: usize) -> f64 {
        let (r, mut p) = (row - self.row0 as f64 + self.q as f64, (col - self.col0 as f64).rem_euclid(nlon as f64));
        if p > self.cols as f64 + nlon as f64 / 2.0 - self.cols as f64 / 2.0 { p -= nlon as f64; }
        let (i, j) = (r.floor(), p.floor());
        let w = |f: f64| { let a = 1.0 - f; [a * a * a / 6.0, (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, (4.0 - 6.0 * a * a + 3.0 * a * a * a) / 6.0, f * f * f / 6.0] };
        let (a, b) = (w(r - i), w(p - j));
        let hold = |k: f64, n: usize| k.clamp(0.0, n as f64 - 1.0) as usize;
        let mut s = 0.0;
        for x in 0..4 { for y in 0..4 { s += a[x] * b[y] * self.c[hold(i + x as f64 - 1.0, self.rows) * self.cols + hold(j + y as f64 - 1.0, self.cols)]; } }
        s
    }
}
/// Row and column of a direction (sheets.py lookup): rings are near even in the angle from the pole. `ang`: angles of the rings, falling.
pub fn ring_of(d: [f64; 3], ang: &[f64], nlon: usize) -> (f64, f64) {
    let (th, n) = (d[2].clamp(-1.0, 1.0).acos(), ang.len());
    // np.interp on the turned arrays: rows count from the south
    let r = if th >= ang[0] { 0.0 } else if th <= ang[n - 1] { (n - 1) as f64 } else {
        let i = ang.partition_point(|&a| a > th) - 1;
        i as f64 + (ang[i] - th) / (ang[i] - ang[i + 1])
    };
    (r, (d[1].atan2(d[0]) / (2.0 * PI) * nlon as f64).rem_euclid(nlon as f64))
}

/// A sky of nlat rings, made piece by piece.
pub struct Sky { pub nlat: usize, pub nlon: usize, mu: Vec<f64>, ang: Vec<f64>, rest: Option<Alm>, bend: Alm }
impl Sky {
    /// `bend`: the potential of the bending on `rings` rings (lens_potential), or nothing.
    pub fn new(t: &Tables, nlat: usize, seed: u64, random: bool, bend: Option<(&[f64], usize)>) -> Sky {
        let (mu, _) = leggauss(nlat);
        let ang = mu.iter().map(|m| m.acos()).collect();
        let bend = match bend { Some((map, rings)) => { let (m, w) = leggauss(rings); analyse(map, &m, &w, 260.min(rings - 1)) } None => Alm::new(0) };
        Sky { nlat, nlon: 2 * nlat, mu, ang, rest: random.then(|| rest(t, seed)), bend }
    }
    fn dir(&self, row: usize, col: usize) -> [f64; 3] {
        let (m, p) = (self.mu[row], 2.0 * PI * col as f64 / self.nlon as f64);
        let s = (1.0 - m * m).sqrt();
        [s * p.cos(), s * p.sin(), m]
    }
    /// Over a pole a row goes on on the other side.
    fn over(&self, row: isize, col: isize) -> (usize, usize) {
        let (n, k) = (self.nlat as isize, self.nlon as isize);
        let (r, c) = if row < 0 { (-1 - row, col + k / 2) } else if row >= n { (2 * n - 1 - row, col + k / 2) } else { (row, col) };
        (r as usize, c.rem_euclid(k) as usize)
    }
    /// dT/T of rows x cols points: the shared field to band `top`, the random rest, bent by the matter in front (sheets.py full_temperature). `field` projects directions.
    pub fn piece(&self, row0: usize, rows: usize, col0: usize, cols: usize, field: impl Fn(&[f64]) -> Vec<f64>) -> Vec<f32> {
        // The spline's own reach dies away by .27 a point: ten points beyond the edge leave 2e-6.
        let bent = self.bend.lmax > 0;
        let edge = if bent { 10isize } else { 0 };
        let (nr, nc) = (rows + 2 * edge as usize, cols + 2 * edge as usize);
        let places: Vec<(usize, usize)> = (0..nr * nc).map(|i| self.over(row0 as isize - edge + (i / nc) as isize, col0 as isize - edge + (i % nc) as isize)).collect();
        let d: Vec<f64> = places.iter().flat_map(|&(r, c)| self.dir(r, c)).collect();
        let mut m = field(&d);
        if let Some(a) = &self.rest {
            let mut need: Vec<usize> = places.iter().map(|p| p.0).collect();
            need.sort_unstable(); need.dedup();
            let mu: Vec<f64> = need.iter().map(|&r| self.mu[r]).collect();
            let s = synthesise(a, &mu, self.nlon);
            for (v, &(r, c)) in m.iter_mut().zip(&places) { *v += s[need.binary_search(&r).unwrap() * self.nlon + c]; }
        }
        if !bent { return m.iter().map(|&v| v as f32).collect(); }
        // slopes of the potential by differences, as np.gradient over the rings and round them
        let near: Vec<usize> = (row0.max(1) - 1..(row0 + rows + 1).min(self.nlat)).collect();
        let mu: Vec<f64> = near.iter().map(|&r| self.mu[r]).collect();
        let phi = synthesise(&self.bend, &mu, self.nlon);
        let at = |r: usize, c: usize| phi[(r - near[0]) * self.nlon + c % self.nlon];
        let map = Rings::new(m, nr, nc, row0 as isize - edge, col0 as isize - edge);
        let mut out = vec![0f32; rows * cols];
        for i in 0..rows { for j in 0..cols {
            let (r, c) = (row0 + i, (col0 + j) % self.nlon);
            let a = &self.ang;
            let dt = if r == 0 { (at(1, c) - at(0, c)) / (a[1] - a[0]) } else if r == self.nlat - 1 { (at(r, c) - at(r - 1, c)) / (a[r] - a[r - 1]) } else {
                let (h0, h1) = (a[r] - a[r - 1], a[r + 1] - a[r]);
                (h0 * h0 * at(r + 1, c) + (h1 * h1 - h0 * h0) * at(r, c) - h1 * h1 * at(r - 1, c)) / (h0 * h1 * (h0 + h1))
            };
            let (mu, s) = (self.mu[r], (1.0 - self.mu[r].powi(2)).sqrt());
            let dp = (at(r, c + 1) - at(r, c + self.nlon - 1)) / (4.0 * PI / self.nlon as f64) / s;
            let (sp, cp) = (2.0 * PI * c as f64 / self.nlon as f64).sin_cos();
            let q = self.dir(r, c);
            let mut e = [q[0] + dt * mu * cp - dp * sp, q[1] + dt * mu * sp + dp * cp, q[2] - dt * s];
            let l = (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]).sqrt();
            for v in e.iter_mut() { *v /= l; }
            let (mut row, mut col) = ring_of(e, a, self.nlon);
            // a ray bent over the pole comes back on the piece's own side
            let half = self.nlon as f64 / 2.0;
            let off = ((col - c as f64) + half).rem_euclid(self.nlon as f64) - half;
            if off.abs() > half / 2.0 && (r < 12 || r + 12 > self.nlat) { row = if r < 12 { -1.0 - row } else { 2.0 * self.nlat as f64 - 1.0 - row }; col += half; }
            out[i * cols + j] = map.read(row, col, self.nlon) as f32;
        } }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn harmonics_there_and_back() {
        let (mu, w) = leggauss(180);
        assert!((w.iter().sum::<f64>() - 2.0).abs() < 1e-12);
        let a = gaussian(&vec![1.0; 151], 3);
        let b = analyse(&synthesise(&a, &mu, 360), &mu, &w, 150);
        assert!(a.re.iter().zip(&b.re).chain(a.im.iter().zip(&b.im)).all(|(x, y)| (x - y).abs() < 1e-9));
    }
}

/// Slopes of the bending's potential on `rings` rings, twice as many points in each: with the angle from the pole, then along the ring (sheets.py full_temperature; waves to l = 260).
pub fn deflection(potential: &[f64], rings: usize) -> Vec<f32> {
    let (mu, w) = leggauss(rings);
    let mut a = analyse(potential, &mu, &w, 260.min(rings - 1));
    let nlon = 2 * rings;
    let e = 1e-3;
    let shifted = |s: f64| -> Vec<f64> { mu.iter().map(|m| (m.acos() + s * e).cos()).collect() };
    let (north, south) = (synthesise(&a, &shifted(-1.0), nlon), synthesise(&a, &shifted(1.0), nlon));
    for m in 0..=a.lmax { let o = a.at(m); for i in o..o + a.lmax + 1 - m { let (r, j) = (a.re[i], a.im[i]); a.re[i] = -(m as f64) * j; a.im[i] = m as f64 * r; } }
    let round = synthesise(&a, &mu, nlon);
    (0..rings * nlon).flat_map(|i| { let s = (1.0 - mu[i / nlon].powi(2)).sqrt(); [((south[i] - north[i]) / (2.0 * e)) as f32, (round[i] / s) as f32] }).collect()
}
