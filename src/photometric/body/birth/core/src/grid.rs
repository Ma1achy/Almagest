//! The star-centred grid of one system: `Scene.__init__` of planet-discs-3/light.py, `build` of disc.py, `coarsen` of planet-discs-2/volume.py, line by line.
//! One row of latitude at a time: every shadow runs along a row, so rows need nothing of one another.
use crate::disc::{*, K::*};
use crate::noise::*;
use std::f64::consts::PI;

/// A solved flow as flow.py left it. `cavity`, `edge`: of its entry in flow.LIBRARY.
pub struct Flow { pub nr: usize, pub nf: usize, pub nt: usize, pub nq: usize, pub edge: f64, pub cavity: bool, pub blur: f64, pub rc: Vec<f64>, pub s: Vec<f32>, pub d: Vec<f32>, pub t: Vec<f32>, pub planets: Vec<[f64; 3]> }
pub struct Scene { pub p: Rec, pub m: Map, pub d: Map, pub ht: Map, pub st: Vec<Stream>, pub r0: f64, pub dl: f64, pub shape: [usize; 3], pub octaves: i64, pub rout: f64, pub around: bool, /// Drawn by the second pass's law. 
    pub second: bool }

fn sm(a: f64) -> f64 { a * a * (3.0 - 2.0 * a) }
/// scipy's gaussian_filter1d along one axis of (outer, n, inner), four widths far; edges held or going round.
pub fn blur1(v: &mut [f64], outer: usize, n: usize, inner: usize, sigma: f64, wrap: bool) {
    let rad = (4.0 * sigma + 0.5) as i64; let w: Vec<f64> = (-rad..=rad).map(|x| (-0.5 / (sigma * sigma) * (x * x) as f64).exp()).collect(); let sum: f64 = w.iter().sum();
    let mut line = vec![0.0; n];
    for a in 0..outer { for c in 0..inner {
        for i in 0..n { line[i] = v[(a * n + i) * inner + c]; }
        for i in 0..n as i64 {
            let mut o = 0.0;
            for k in -rad..=rad { let j = i + k; let j = if wrap { j.rem_euclid(n as i64) } else { j.clamp(0, n as i64 - 1) }; o += w[(k + rad) as usize] / sum * line[j as usize]; }
            v[(a * n + i as usize) * inner + c] = o;
        }
    } }
}

impl Scene {
    pub fn new(p: Rec, flow: Option<Flow>, st: Vec<Stream>, r0: f64, rmax: f64, shape: [usize; 3], octaves: i64, second: bool) -> Scene {
        let one = || Map { n: 2, m: 2, v: vec![1.0; 4] }; let mut s = Scene { m: one(), d: one(), ht: Map { n: 1, m: 1, v: vec![1.0] }, r0, dl: (rmax / r0).ln() / shape[0] as f64, shape, octaves, rout: p[RD] * if second { 7.0 } else { 5.0 }, second, around: second || p[ENV] + p[CLOUD] > 0.0 || !st.is_empty(), st, p };
        if let Some(f) = flow { s.lay(f); }
        if s.p[SNOWD] > 0.0 {
            let (n, m) = (320, 512); let mut v = Vec::with_capacity(n * m); let sd = s.p[SEED] as i64;
            for i in 0..n { for j in 0..m {
                let lr = 0.2f64.ln() + 25f64.ln() * (i as f64 + 0.5) / n as f64; let ph = (j as f64 + 0.5) / m as f64 * 2.0 * PI; let r = lr.exp() * s.p[RMAP];
                v.push([SNOW1, SNOW2, SNOW3].into_iter().enumerate().map(|(i, k)| front(r, ph, s.p[k], i, 0.97, sd).powf(2.2)).product::<f64>() as f32);
            } }
            s.d = Map { n, m, v };
        }
        s.p.0[CELL as usize] = s.dl.max(2.0 * PI / shape[2] as f64);
        s
    }
    fn lay(&mut self, f: Flow) {
        let (n, m) = (f.nr, f.nf); let mut b: Vec<f64> = f.rc.iter().map(|&r| 1.0 / r * (-(r / f.edge).powi(2)).exp() + 2e-4).collect();
        let near = (0..n).fold(0, |a, i| if (f.rc[i] - 1.0).abs() < (f.rc[a] - 1.0).abs() { i } else { a }); let b1 = b[near]; for x in &mut b { *x /= b1; }
        let mut mm = vec![0f64; n * m]; let mut d = vec![0f32; n * m];
        for i in 0..n {
            let rc = f.rc[i]; let wide = if f.cavity { 1.0 } else { ((rc - 0.26) / 0.08).max(0.0).min(1.0) } * sm(((3.9 - rc) / 1.6).max(0.0).min(1.0)); let k = if self.second { 1.0 } else { sm(((rc - 0.24) / 0.16).max(0.0).min(1.0)) };
            for j in 0..m {
                let o = i * m + j; let q = 1.0 + (f.s[o] as f64 / b[i].max(2e-3) - 1.0) * wide;
                mm[o] = (if q > 3.0 { 3.0 + 3.0 * ((q - 3.0) / 3.0).tanh() } else { q }) as f32 as f64;
                let e = (f.d[o] as f64 / b[i].max(2e-3)).min(40.0) as f32 as f64; d[o] = (1.0 + (e - 1.0) * k) as f32;
            }
        }
        if f.blur > 0.0 { blur1(&mut mm, 1, n, m, f.blur, false); blur1(&mut mm, n, m, 1, f.blur, true); for x in &mut mm { *x = *x as f32 as f64; } }
        // A planet's gas is its own small disc, drawn apart: take the peak out of the map.
        for &[a, q, p] in &f.planets {
            let hill = a * (q / 3.0).powf(1.0 / 3.0);
            for i in 0..n {
                let mut row: Vec<f64> = mm[i * m..(i + 1) * m].to_vec(); row.sort_by(f64::total_cmp); let med = if m % 2 == 1 { row[m / 2] } else { 0.5 * (row[m / 2 - 1] + row[m / 2]) };
                for j in 0..m {
                    let ph = (j as f64 + 0.5) / m as f64 * 2.0 * PI; let dd = f64::hypot(f.rc[i] * ph.cos() - a * p.cos(), f.rc[i] * ph.sin() - a * p.sin()) / hill;
                    let k = if q < 0.05 || self.second { (1.6 - dd).max(0.0).min(1.0) } else { (2.5 - 2.0 * dd).max(0.0).min(1.0) }; let v = mm[i * m + j]; mm[i * m + j] = (v * (1.0 - k) + v.min(med) * k) as f32 as f64;
                }
            }
        }
        self.m = Map { n, m, v: mm.iter().map(|&x| x as f32).collect() }; self.d = Map { n, m, v: d }; self.ht = Map { n: f.nt, m: f.nq, v: f.t };
    }
    /// Row j of the grid: for each radius, each azimuth: small, medium, and their columns to the star.
    pub fn row(&self, j: usize, g: &mut [f32]) {
        let [nr, nt, nf] = self.shape; let p = &self.p; let lat = lat_of(j, nt); let (cl, sl) = (lat.cos(), lat.sin());
        for k in 0..nf {
            let phi = 2.0 * PI * (k as f64 + 0.5) / nf as f64; let (cx, sx) = (phi.cos() * cl, phi.sin() * cl);
            let mut n0 = inner_column(p, lat, phi); let mut n1 = 0.3 * n0; let mut so = 0.0;
            for i in 0..nr {
                let r = self.r0 * (self.dl * (i as f64 + 0.5)).exp(); let (x, y, z) = (r * cx, r * sx, r * sl); let (mut a, mut b) = (0.0, 0.0);
                if r < self.rout { (a, b) = (if self.second { crate::second::disc_at } else { disc_at })(p, &self.m, &self.ht, x, y, z, r, 0, self.octaves); }
                if self.around && r > 12.0 {
                    if i % 2 == 0 { let e = if so == 0.0 { 1.0 } else { 0.5 }; let sn = surroundings(p, &self.st, x, y, z, r, 5); a += e * sn + (1.0 - e) * so; so = sn; } else { a += so; }
                }
                let d = r * self.dl; n0 += 0.5 * d * a; n1 += 0.5 * d * b;
                let o = 4 * (i * nf + k); g[o] = a as f32; g[o + 1] = b as f32; g[o + 2] = n0 as f32; g[o + 3] = n1 as f32;
                n0 += 0.5 * d * a; n1 += 0.5 * d * b;
            }
        }
    }
    /// Row j of a finer wedge (`build_wedge` of disc.py): from r1 to r2, half its opening in latitude, its middle azimuth and half width. The columns start at the star, along the wedge's own direction, on the grid's steps: the old program read them from its grid.
    pub fn wedge(&self, w: &[f64], shape: [usize; 3], octaves: i64, j: usize) -> Vec<f32> {
        let [nr, nt, nf] = shape; let (r1, r2, la, pm, pw) = (w[0], w[1], w[2], w[3], w[4]); let dw = (r2 / r1).ln() / nr as f64; let p = &self.p; let mut fine = Rec(p.0); fine.0[CELL as usize] = dw.max(2.0 * pw / nf as f64);
        let lat = la * (2.0 * (j as f64 + 0.5) / nt as f64 - 1.0); let (cl, sl) = (lat.cos(), lat.sin()); let mut g = vec![0f32; nr * nf * 4];
        for k in 0..nf {
            let phi = pm + pw * (2.0 * (k as f64 + 0.5) / nf as f64 - 1.0); let (cx, sx) = (phi.cos() * cl, phi.sin() * cl); let mut n0 = inner_column(p, lat, phi); let mut n1 = 0.3 * n0; let ln = (r1 / self.r0).ln() / self.dl;
            for i in 0..ln.ceil().max(0.0) as usize {
                let part = (ln - i as f64).min(1.0); let r = self.r0 * (self.dl * (i as f64 + 0.5 * part)).exp(); let (x, y, z) = (r * cx, r * sx, r * sl); let (mut a, b) = if r < self.rout { disc_at(p, &self.m, &self.ht, x, y, z, r, 0, self.octaves) } else { (0.0, 0.0) };
                if self.around && r > 12.0 { a += surroundings(p, &self.st, x, y, z, r, 5); } n0 += part * r * self.dl * a; n1 += part * r * self.dl * b;
            }
            for i in 0..nr {
                let r = r1 * (dw * (i as f64 + 0.5)).exp(); let (a, b) = disc_at(&fine, &self.m, &self.ht, r * cx, r * sx, r * sl, r, 0, octaves); let d = r * dw; n0 += 0.5 * d * a; n1 += 0.5 * d * b;
                let o = 4 * (i * nf + k); g[o] = a as f32; g[o + 1] = b as f32; g[o + 2] = n0 as f32; g[o + 3] = n1 as f32; n0 += 0.5 * d * a; n1 += 0.5 * d * b;
            }
        }
        g
    }
    /// What row j adds to the coarse copy: two densities a coarse cell (radius, azimuth) by solid angle, and the column at the first shell. The weight is cos(lat) for each fine cell.
    pub fn coarse(&self, j: usize, g: &[f32], by: [usize; 3]) -> Vec<f64> {
        let [nr, nt, nf] = self.shape; let (fr, ff) = (by[0], by[2]); let (cr, cf) = (nr / fr, nf / ff); let c = lat_of(j, nt).cos(); let mut out = vec![0.0; cr * cf * 2 + cf];
        for i in 0..cr * fr { for k in 0..cf * ff { let o = (i / fr * cf + k / ff) * 2; let q = 4 * (i * nf + k); out[o] += c * g[q] as f64; out[o + 1] += c * g[q + 1] as f64; } }
        for k in 0..cf * ff { out[cr * cf * 2 + k / ff] += g[4 * k + 2] as f64; }
        out
    }
}
