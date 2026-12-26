//! Light thrown by even small drops of water, by angle, for a sun of its real width: cloud/planet-air (phases.py, drops, Lorentz-Mie) as cloud/planet-effects asked it (py/tables.py, drops).
//! rustc --edition 2021 -O tools/ground/drops.rs -o drops && ./drops src/makers/ground/effects/drops.bin
//! Written: eight radii (3, 4, 5, 6.5, 8, 10, 13, 17 um) by 1024 angles, pi (i / 1023)^2 from the way the light goes, each 4 pi p in red, green and blue, as ice.rs writes them.
use std::f64::consts::PI;
#[derive(Clone, Copy)] struct C(f64, f64); impl C { fn add(self, o: C) -> C { C(self.0 + o.0, self.1 + o.1) } fn sub(self, o: C) -> C { C(self.0 - o.0, self.1 - o.1) } fn mul(self, o: C) -> C { C(self.0 * o.0 - self.1 * o.1, self.0 * o.1 + self.1 * o.0) } fn k(self, k: f64) -> C { C(self.0 * k, self.1 * k) } fn div(self, o: C) -> C { let n = o.0 * o.0 + o.1 * o.1; C((self.0 * o.0 + self.1 * o.1) / n, (self.1 * o.0 - self.0 * o.1) / n) } fn n2(self) -> f64 { self.0 * self.0 + self.1 * self.1 } }
/// |S1|^2 + |S2|^2 of a clear sphere of size x and index m at cosines mu (Bohren and Huffman's series).
fn mie(x: f64, m: f64, mu: &[f64], w: f64, sum: &mut [f64]) {
    let top = (x + 4.05 * x.powf(1.0 / 3.0) + 2.0).ceil() as usize; let y = m * x; let far = top.max(y.ceil() as usize) + 16; let mut d = vec![0.0; far + 1]; for n in (1..=far).rev() { let q = n as f64 / y; d[n - 1] = q - 1.0 / (d[n] + q); }
    let (mut p0, mut p1) = (x.cos(), x.sin()); let (mut c0, mut c1) = (-x.sin(), x.cos()); let mut xi1 = C(p1, -c1); let _ = &mut p0; let mut a = vec![C(0.0, 0.0); top + 1]; let mut b = a.clone();
    for n in 1..=top { let f = n as f64; let p = (2.0 * f - 1.0) * p1 / x - p0; let c = (2.0 * f - 1.0) * c1 / x - c0; let xi = C(p, -c); let u = d[n] / m + f / x; let v = d[n] * m + f / x; a[n] = C(u * p - p1, 0.0).div(xi.k(u).sub(xi1)); b[n] = C(v * p - p1, 0.0).div(xi.k(v).sub(xi1)); p0 = p1; p1 = p; c0 = c1; c1 = c; xi1 = C(p1, -c1); }
    for (k, &z) in mu.iter().enumerate() { let (mut pi0, mut pi1) = (0.0, 1.0); let (mut s1, mut s2) = (C(0.0, 0.0), C(0.0, 0.0)); for n in 1..=top { let f = n as f64; let t = f * z * pi1 - (f + 1.0) * pi0; let g = (2.0 * f + 1.0) / (f * (f + 1.0)); s1 = s1.add(a[n].k(pi1).add(b[n].k(t)).k(g)); s2 = s2.add(a[n].k(t).add(b[n].k(pi1)).k(g)); let next = ((2.0 * f + 1.0) * z * pi1 - (f + 1.0) * pi0) / f; pi0 = pi1; pi1 = next; } sum[k] += w * (s1.n2() + s2.n2()); }
}
fn table(r: f64, l: f64, th: &[f64]) -> Vec<f64> {
    let (v, n) = (0.006f64, 60usize); let mu: Vec<f64> = th.iter().map(|t| t.cos()).collect(); let (lo, hi) = ((1.0 - 2.2 * v.sqrt()).max(0.3), 1.0 + 2.8 * v.sqrt()); let rs: Vec<f64> = (0..n).map(|i| r * (lo + (hi - lo) * i as f64 / (n - 1) as f64)).collect(); let ln: Vec<f64> = rs.iter().map(|q| (1.0 - 3.0 * v) / v * q.ln() - (q - r) / (r * v)).collect(); let top = ln.iter().cloned().fold(f64::MIN, f64::max);
    let m = 1.3199 + 0.00653 / (l * l) - 0.0001 / l.powi(4); let mut i = vec![0.0; th.len()]; for (q, w) in rs.iter().zip(&ln) { mie(2.0 * PI * q / l, m, &mu, (w - top).exp(), &mut i); }
    let mean: f64 = (1..th.len()).map(|k| 0.5 * (i[k] + i[k - 1]) * (mu[k - 1] - mu[k])).sum::<f64>() / 2.0; i.iter().map(|x| x / mean).collect()
}
/// Average over the sun's disc.
fn smear(p: &[f64], th: &[f64]) -> Vec<f64> {
    let q: Vec<f64> = (0..9).map(|k| (k as f64 + 0.5) / 4.5 - 1.0).collect(); let all: f64 = q.iter().map(|x| (1.0 - x * x).sqrt()).sum(); let wide = 0.267f64.to_radians(); let at = |t: f64| { let x = (t / PI).sqrt() * (th.len() - 1) as f64; let mut i = (x as usize).min(th.len() - 2); while i > 0 && th[i] > t { i -= 1; } while i < th.len() - 2 && th[i + 1] < t { i += 1; } let f = ((t - th[i]) / (th[i + 1] - th[i])).clamp(0.0, 1.0); p[i] * (1.0 - f) + p[i + 1] * f };
    th.iter().map(|t| q.iter().map(|a| { let s = (t + a * wide).abs(); let s = if s > PI { 2.0 * PI - s } else { s }; (1.0 - a * a).sqrt() / all * at(s) }).sum()).collect()
}
fn main() {
    let out = std::env::args().nth(1).unwrap(); let th: Vec<f64> = (0..1024).map(|i| PI * (i as f64 / 1023.0).powi(2)).collect(); let mut o = vec![];
    for r in [3.0, 4.0, 5.0, 6.5, 8.0, 10.0, 13.0, 17.0] {
        let c: Vec<Vec<f64>> = [0.610, 0.550, 0.465].iter().map(|l| { let mut s = vec![0.0; 1024]; for d in [-0.025, -0.0125, 0.0, 0.0125, 0.025] { for (a, b) in s.iter_mut().zip(smear(&table(r, l + d, &th), &th)) { *a += b / 5.0; } } s }).collect();
        for i in 0..1024 { let v = [c[0][i], c[1][i], c[2][i]]; let top = v[0].max(v[1]).max(v[2]).max(1e-9); let e = (top.log2().floor() as i32 + 1).clamp(-15, 16); let k = 2f64.powi(9 - e); let q = v.map(|x| ((x * k).round() as u32).min(511)); o.extend_from_slice(&(q[0] | q[1] << 9 | q[2] << 18 | ((e + 15) as u32) << 27).to_le_bytes()); }
        let ring = |c: &Vec<f64>| (1..1023).find(|&i| th[i] > 0.02 && c[i] > c[i - 1] && c[i] >= c[i + 1]).map_or(0.0, |i| th[i].to_degrees()); println!("drops {r}: straight ahead {:.0}, first ring at {:.2} {:.2} {:.2} degrees", c[1][0], ring(&c[0]), ring(&c[1]), ring(&c[2]));
    } std::fs::write(out, o).unwrap();
}
