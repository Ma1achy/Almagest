//! Light scattered more than once: `scatter_mc` of discs-systems/transfer.py and `Scene.many` of planet-discs-3/light.py, line by line, with the random numbers of numpy's
//! generator (MT19937, 53 bits), so that packets fly the same ways.
use crate::noise::LATK;
use crate::grid::blur1;
use std::f64::consts::PI;
pub const AUCM: f64 = 1.495978707e13;

pub struct Mt { s: [u32; 624], i: usize }
impl Mt {
    pub fn new(seed: u32) -> Mt { let mut s = [0u32; 624]; let mut q = seed; for (i, x) in s.iter_mut().enumerate() { *x = q; q = (q ^ (q >> 30)).wrapping_mul(1812433253).wrapping_add(i as u32 + 1); } Mt { s, i: 624 } }
    fn word(&mut self) -> u32 {
        if self.i == 624 {
            for k in 0..624 { let y = (self.s[k] & 0x8000_0000) | (self.s[(k + 1) % 624] & 0x7fff_ffff); self.s[k] = self.s[(k + 397) % 624] ^ (y >> 1) ^ if y & 1 == 1 { 0x9908_b0df } else { 0 }; }
            self.i = 0;
        }
        let mut y = self.s[self.i]; self.i += 1; y ^= y >> 11; y ^= (y << 7) & 0x9d2c_5680; y ^= (y << 15) & 0xefc6_0000; y ^ (y >> 18)
    }
    pub fn f(&mut self) -> f64 { let (a, b) = (self.word() >> 5, self.word() >> 6); (a as f64 * 67108864.0 + b as f64) / 9007199254740992.0 }
}

/// Cells of the coarse copy and two densities in each, per cm of path; angles from the pole.
pub struct Coarse { pub nr: usize, pub nt: usize, pub nf: usize, pub r: Vec<f64>, pub th: Vec<f64>, ph: Vec<f64>, ct2: Vec<f64>, edge: Vec<(f64, f64)>, pub rho: Vec<f64> }
pub type At = (i64, usize, usize);
/// One wavelength: k_abs, k_sca, g for the small grains and the medium ones.
pub type Opt = [[f64; 3]; 2];

fn first_not_below(v: &[f64], x: f64) -> usize { v.partition_point(|&a| a < x) }
impl Coarse {
    /// `sums`: rows of latitude as grid.rs `coarse` gives them, added up over the `ft` fine rows of each coarse one, from the south up; `weight`: their cos(lat) added up, times fr ff.
    pub fn new(shape: [usize; 3], by: [usize; 3], r0: f64, dl: f64, sums: &[f64]) -> Coarse {
        let (nr, nt, nf) = (shape[0] / by[0], shape[1] / by[1], shape[2] / by[2]); let [fr, ft, ff] = by; let row = nr * nf * 2 + nf;
        let r: Vec<f64> = (0..=nr).map(|i| r0 * (dl * fr as f64 * i as f64).exp()).collect(); let mut th = vec![0.0; nt + 1]; th[nt] = PI;
        for (j, t) in th.iter_mut().enumerate().take(nt).skip(1) { let u = 1.0 - 2.0 * j as f64 / nt as f64; *t = PI / 2.0 - PI / 2.0 * (LATK * u + (1.0 - LATK) * u * u * u); }
        let ph: Vec<f64> = (0..=nf).map(|k| 2.0 * PI * k as f64 / nf as f64).collect(); let mut rho = vec![0.0; nr * nt * nf * 2];
        for j in 0..nt {
            let low = nt - 1 - j; let s = &sums[low * row..(low + 1) * row]; let w: f64 = (0..ft).map(|q| crate::noise::lat_of(low * ft + q, nt * ft).cos()).sum::<f64>() * (fr * ff) as f64;
            for i in 0..nr { for k in 0..nf { for c in 0..2 { rho[((i * nt + j) * nf + k) * 2 + c] = s[(i * nf + k) * 2 + c] / w / AUCM; } } }
            for k in 0..nf { rho[(j * nf + k) * 2] += s[nr * nf * 2 + k] / (ft * ff) as f64 / ((r[1] - r[0]) * AUCM); }
        }
        let ct2 = th.iter().map(|t| t.cos() * t.cos().abs()).collect(); let edge = ph.iter().map(|p| (p.cos(), p.sin())).collect();
        Coarse { nr, nt, nf, r, th, ph, ct2, edge, rho }
    }
    /// Cells between any walls, with densities for each cm.
    pub fn of(r: Vec<f64>, th: Vec<f64>, nf: usize, rho: Vec<f64>) -> Coarse {
        let ph: Vec<f64> = (0..=nf).map(|k| 2.0 * PI * k as f64 / nf as f64).collect(); let ct2 = th.iter().map(|t| t.cos() * t.cos().abs()).collect(); let edge = ph.iter().map(|p| (p.cos(), p.sin())).collect(); Coarse { nr: r.len() - 1, nt: th.len() - 1, nf, r, th, ph, ct2, edge, rho }
    }
    /// Distance to the next cell wall and the cell beyond it.
    #[inline(always)]
    pub fn walk(&self, x: f64, y: f64, z: f64, dx: f64, dy: f64, dz: f64, c0: At) -> (f64, At) {
        let (i, j, k) = c0; let ii = i as usize; let r = &self.r; let b = x * dx + y * dy + z * dz; let rr = x * x + y * y + z * z; let mut best = 1e30; let mut n = c0;
        let c = rr - r[ii + 1] * r[ii + 1]; let d = b * b - c;
        if d > 0.0 { let t = -b + d.sqrt(); if t < best && t > 0.0 { best = t; n = (i + 1, j, k); } }
        if b < 0.0 { let c = rr - r[ii] * r[ii]; let d = b * b - c; if d > 0.0 { let t = -b - d.sqrt(); if 0.0 < t && t < best { best = t; n = (i - 1, j, k); } } }
        for s in 0..2 {
            let jj = j + s; if jj == 0 || jj == self.nt { continue; }
            let w = self.ct2[jj]; let to = if s == 1 { j + 1 } else { j.wrapping_sub(1) };
            if w.abs() < 1e-12 { if dz != 0.0 { let t = -z / dz; if 1e-13 * r[ii + 1] < t && t < best { best = t; n = (i, to, k); } } continue; }
            let m = w.abs(); let a = dz * dz - m; let bb = z * dz - m * b; let q = z * z - m * rr; let d = bb * bb - a * q;
            if d < 0.0 || a == 0.0 { continue; }
            let d = d.sqrt();
            for sg in 0..2 { let t = (-bb + if sg == 1 { d } else { -d }) / a; if 1e-12 * r[ii + 1] < t && t < best && (z + t * dz) * w > 0.0 { best = t; n = (i, to, k); } }
        }
        if self.nf > 1 { for s in 0..2 {
            let (cs, sn) = self.edge[k + s]; let de = dy * cs - dx * sn;
            if de != 0.0 { let t = (x * sn - y * cs) / de; if 1e-12 * r[ii + 1] < t && t < best && (x + t * dx) * cs + (y + t * dy) * sn > 0.0 { best = t; n = (i, j, if s == 1 { (k + 1) % self.nf } else { (k + self.nf - 1) % self.nf }); } }
        } }
        (best, n)
    }
    pub fn locate(&self, x: f64, y: f64, z: f64) -> At {
        let rr = (x * x + y * y + z * z).sqrt(); let i = first_not_below(&self.r, rr) as i64 - 1; let j = first_not_below(&self.th, (z / rr).min(1.0).max(-1.0).acos()) as i64 - 1;
        let k = (y.atan2(x).rem_euclid(2.0 * PI) / (2.0 * PI) * (self.ph.len() - 1) as f64) as usize;
        (i.max(0).min(self.r.len() as i64 - 2), j.max(0).min(self.th.len() as i64 - 2) as usize, k.min(self.ph.len() - 2))
    }
    /// One thread's packets: sums of path and of path along the three directions in each cell.
    pub fn fly(&self, opt: &Opt, packets: usize, seed: u32) -> Vec<f64> {
        let (nr, nt, nf) = (self.nr as i64, self.nt, self.nf); let mut acc = vec![0.0; self.nr * nt * nf * 4]; let mut g = Mt::new(seed); let rho = |c: At| { let o = ((c.0 as usize * nt + c.1) * nf + c.2) * 2; (self.rho[o], self.rho[o + 1]) };
        for _ in 0..packets {
            let mu = if g.f() < 0.5 { 2.0 * g.f() - 1.0 } else { 0.5 * (2.0 * g.f() - 1.0) }; let mut w = 1.0 / (0.5 + if mu.abs() < 0.5 { 1.0 } else { 0.0 });
            let f = 2.0 * PI * g.f(); let s = (1.0 - mu * mu).sqrt(); let (mut dx, mut dy, mut dz) = (s * f.cos(), s * f.sin(), mu); let e = self.r[0] * 1.0000001; let (mut x, mut y, mut z) = (e * dx, e * dy, e * dz);
            let mut c = self.locate(x, y, z); let mut order = 0;
            // First flight: force an interaction so thin parts are sampled too.
            let mut tau = 0.0; let (mut cc, mut xx, mut yy, mut zz) = (c, x, y, z);
            loop {
                let (t, a) = self.walk(xx, yy, zz, dx, dy, dz, cc); let q = rho(cc); tau += t * AUCM * (q.0 * (opt[0][0] + opt[0][1]) + q.1 * (opt[1][0] + opt[1][1]));
                xx += t * dx; yy += t * dy; zz += t * dz; cc = a; if cc.0 >= nr || cc.0 < 0 || tau > 60.0 { break; }
            }
            if tau < 1e-9 { continue; }
            let p = -(-tau).exp_m1(); w *= p; let mut need = -(-g.f() * p).ln_1p();
            loop {
                let q = rho(c); let (es, el) = (q.0 * AUCM, q.1 * AUCM); let (ks, kl) = (es * (opt[0][0] + opt[0][1]), el * (opt[1][0] + opt[1][1])); let kt = ks + kl;
                let (mut t, a) = self.walk(x, y, z, dx, dy, dz, c); let hit = kt * t >= need; if hit { t = need / kt; }
                if order > 0 {
                    let (mx, my, mz) = (x + 0.5 * t * dx, y + 0.5 * t * dy, z + 0.5 * t * dz); let rh = (mx * mx + my * my).sqrt() + 1e-30; let rr = (rh * rh + mz * mz).sqrt();
                    let dr = (mx * dx + my * dy + mz * dz) / rr; let df = (my * dx - mx * dy) / -rh; let dt = ((mx * dx + my * dy) * mz / rh - rh * dz) / rr;
                    let o = ((c.0 as usize * nt + c.1) * nf + c.2) * 4; acc[o] += w * t; acc[o + 1] += w * t * dr; acc[o + 2] += w * t * dt; acc[o + 3] += w * t * df;
                }
                x += t * dx; y += t * dy; z += t * dz;
                if hit {
                    let (ss, sl) = (es * opt[0][1], el * opt[1][1]); w *= (ss + sl) / kt; order += 1;
                    if w < 0.02 { if g.f() < 0.25 { w *= 4.0; } else { break; } }
                    let gg = if g.f() * (ss + sl) < ss { opt[0][2] } else { opt[1][2] }; (dx, dy, dz) = turn(dx, dy, dz, gg, &mut g); need = -g.f().ln();
                } else {
                    need -= kt * t; c = a;
                    if c.0 >= nr { break; }
                    if c.0 < 0 { let bb = x * dx + y * dy + z * dz; let t = -2.0 * bb; x += t * dx; y += t * dy; z += t * dz; let m = 1.0000001 * self.r[0] / (x * x + y * y + z * z).sqrt(); x *= m; y *= m; z *= m; c = self.locate(x, y, z); }
                }
            }
        }
        acc
    }
}
/// New direction after a Henyey-Greenstein scattering.
pub fn turn(dx: f64, dy: f64, dz: f64, g: f64, m: &mut Mt) -> (f64, f64, f64) {
    let u = m.f(); let c = if g.abs() < 1e-4 { 2.0 * u - 1.0 } else { (1.0 + g * g - ((1.0 - g * g) / (1.0 - g + 2.0 * g * u)).powi(2)) / (2.0 * g) };
    let c = c.min(1.0).max(-1.0); let s = (1.0 - c * c).sqrt(); let f = 2.0 * PI * m.f(); let (cf, sf) = (f.cos(), f.sin());
    if dz.abs() > 0.99999 { return (s * cf, s * sf, c * if dz > 0.0 { 1.0 } else { -1.0 }); }
    let q = (1.0 - dz * dz).sqrt(); (s * (dx * dz * cf - dy * sf) / q + dx * c, s * (dy * dz * cf + dx * sf) / q + dy * c, -s * cf * q + dz * c)
}

/// Least squares by Householder turns; `a` by rows of `m` columns.
fn lstsq(mut a: Vec<f64>, mut b: Vec<f64>, m: usize) -> Vec<f64> {
    let n = b.len(); let scale: Vec<f64> = (0..m).map(|c| (0..n).map(|i| a[i * m + c].powi(2)).sum::<f64>().sqrt().max(1e-300)).collect(); for i in 0..n { for c in 0..m { a[i * m + c] /= scale[c]; } }
    for c in 0..m {
        let l = (c..n).map(|i| a[i * m + c].powi(2)).sum::<f64>().sqrt(); if l == 0.0 { continue; }
        let l = if a[c * m + c] > 0.0 { -l } else { l }; let v: Vec<f64> = (c..n).map(|i| a[i * m + c] - if i == c { l } else { 0.0 }).collect(); let vv: f64 = v.iter().map(|x| x * x).sum(); if vv == 0.0 { continue; }
        for k in c..m { let d = 2.0 * (c..n).map(|i| v[i - c] * a[i * m + k]).sum::<f64>() / vv; for i in c..n { a[i * m + k] -= d * v[i - c]; } }
        let d = 2.0 * (c..n).map(|i| v[i - c] * b[i]).sum::<f64>() / vv; for i in c..n { b[i] -= d * v[i - c]; }
    }
    let mut x = vec![0.0; m]; for c in (0..m).rev() { let s: f64 = (c + 1..m).map(|k| a[c * m + k] * x[k]).sum(); x[c] = if a[c * m + c].abs() > 1e-14 { (b[c] - s) / a[c * m + c] } else { 0.0 }; }
    (0..m).map(|c| x[c] / scale[c]).collect()
}
/// The table the march reads: `flown` holds the sums of `fly` for each of three bands. Six numbers a cell (radius, latitude from the south, azimuth): ln J of three bands, flux over J of the
/// middle band outward, along theta and round; the old code gives all bands the middle one's.
pub fn finish(c: &Coarse, flown: &[f64], packets: usize, second: bool) -> Vec<f32> {
    let (nr, nt, nf) = (c.nr, c.nt, c.nf); let n = nr * nt * nf; let mut out = vec![0f32; n * 6]; let mut mean = vec![vec![0.0; nr * nt]; 3]; let at = |i: usize, j: usize, k: usize| (i * nt + j) * nf + k;
    for b in 0..3 {
        let mut tot = [vec![0.0; n], vec![0.0; n], vec![0.0; n], vec![0.0; n]];
        for i in 0..nr { for j in 0..nt { let v = (c.r[i + 1].powi(3) - c.r[i].powi(3)) / 3.0 * (c.th[j].cos() - c.th[j + 1].cos()) * (2.0 * PI / nf as f64); for k in 0..nf { for (q, t) in tot.iter_mut().enumerate() { t[at(i, j, k)] = flown[(b * n + at(i, j, k)) * 4 + q] / (v * packets as f64); } } } }
        let soft = |t: &mut Vec<f64>, s: [f64; 3]| { blur1(t, 1, nr, nt * nf, s[0], false); blur1(t, nr, nt, nf, s[1], false); blur1(t, nr * nt, nf, 1, s[2], true); };
        for t in &mut tot { soft(t, if second { [0.6, 0.5, 0.8] } else { [0.7, 0.6, 1.0] }); }
        for q in 0..4 { let k = f64::max(0.0, 1.0 - q as f64 / 4.0); for a in [q, nt - 1 - q] { for t in &mut tot { for i in 0..nr { let o = at(i, a, 0); let m = t[o..o + nf].iter().sum::<f64>() / nf as f64; for x in &mut t[o..o + nf] { *x = *x * (1.0 - k) + m * k; } } } } }
        let mut wide = tot[0].clone(); soft(&mut wide, [1.5, if second { 0.7 } else { 0.8 }, 3.0]); let most = tot[0].iter().cloned().fold(0.0, f64::max);
        for i in 0..nr { for j in 0..nt {
            let o = at(i, j, 0); let m = tot[0][o..o + nf].iter().sum::<f64>() / nf as f64; mean[b][i * nt + j] = m;
            for k in 0..nf { let o = at(i, j, k); let jj = tot[0][o].max(0.35 * wide[o].min(3.0 * m)).max(1e-12 * most); let to = at(i, nt - 1 - j, k) * 6; out[to + b] = jj.ln() as f32; if b == 1 { for q in 0..3 { out[to + 3 + q] = (tot[q + 1][o] / jj) as f32; } } }
        } }
    }
    // Colour ratios are smooth laws of depth, so packet noise is grey.
    let l = |b: usize| -> Vec<f64> { mean[b].iter().map(|x| x.max(1e-30).ln()).collect() }; let m1 = l(1); let lr: Vec<f64> = (0..nr * nt).map(|o| (c.r[o / nt + 1] * c.r[o / nt]).sqrt().ln()).collect(); let mut x: Vec<f64> = (0..nr * nt).map(|o| m1[o] + 2.0 * lr[o]).collect();
    let top = x.iter().cloned().fold(f64::MIN, f64::max); for v in &mut x { *v -= top; }
    let f = |x: f64, y: f64| [1.0, x, x * x, y, x * y, y * y];
    for b in [0usize, 2] {
        let d: Vec<f64> = l(b).iter().zip(&m1).map(|(a, m)| a - m).collect(); let ok: Vec<f64> = x.iter().map(|&v| if v > -16.0 { 1.0 } else { 0.0 }).collect(); let mut w = ok.clone(); let mut co = vec![0.0; 6];
        for _ in 0..6 {
            co = lstsq((0..x.len()).flat_map(|i| f(x[i], lr[i]).map(|v| v * w[i])).collect(), (0..x.len()).map(|i| d[i] * w[i]).collect(), 6);
            for i in 0..x.len() { let q: f64 = f(x[i], lr[i]).iter().zip(&co).map(|(a, c)| a * c).sum(); w[i] = ok[i] / (0.05 + (d[i] - q).abs()).sqrt(); }
        }
        for i in 0..nr { for j in 0..nt { for k in 0..nf { let o = at(i, j, k) * 6; let y = lr[i * nt]; let xx = (out[o + 1] as f64 + 2.0 * y - top).max(-16.0); let q: f64 = f(xx, y).iter().zip(&co).map(|(a, c)| a * c).sum(); out[o + b] = (out[o + 1] as f64 + q) as f32; } } }
    }
    out
}
