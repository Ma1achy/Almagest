//! Seeded noise. Gradient noise near unit spread; `Tile` is one repeating block of lumpy detail, as a graphics card would hold it.
#[inline(always)] fn h(x: i32, y: i32, z: i32, s: u32) -> u32 { let mut n = (x as u32).wrapping_mul(374761393) ^ (y as u32).wrapping_mul(668265263) ^ (z as u32).wrapping_mul(2147483647) ^ s.wrapping_mul(1274126177); n = (n ^ (n >> 13)).wrapping_mul(1274126177); n = (n ^ (n >> 15)).wrapping_mul(2246822519); n ^ (n >> 16) }
#[inline(always)] pub fn rnd(x: i32, y: i32, z: i32, s: u32) -> f32 { h(x, y, z, s) as f32 / 4294967296.0 }
#[inline(always)] fn g(k: u32, x: f32, y: f32, z: f32) -> f32 { match k & 15 { 0 => x + y, 1 => y - x, 2 => x - y, 3 => -x - y, 4 => x + z, 5 => z - x, 6 => x - z, 7 => -x - z, 8 => y + z, 9 => z - y, 10 => y - z, 11 => -y - z, 12 => x + y, 13 => z - y, 14 => y - x, _ => -y - z } }
#[inline(always)] fn q(t: f32) -> f32 { t * t * t * (t * (t * 6. - 15.) + 10.) }
pub fn pn(x: f32, y: f32, z: f32, s: u32, p: i32) -> f32 {
    let (i, j, k) = (x.floor(), y.floor(), z.floor()); let (a, b, c) = (x - i, y - j, z - k); let (i, j, k) = (i as i32, j as i32, k as i32);
    let w = |v: i32| if p > 0 { v.rem_euclid(p) } else { v }; let (u, v, t) = (q(a), q(b), q(c)); let mut o = [0f32; 8];
    for m in 0..8 { let (d, e, f) = ((m & 1) as i32, (m >> 1 & 1) as i32, (m >> 2) as i32); o[m] = g(h(w(i + d), w(j + e), w(k + f), s), a - d as f32, b - e as f32, c - f as f32) }
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t; 3.4 * l(l(l(o[0], o[1], u), l(o[2], o[3], u), v), l(l(o[4], o[5], u), l(o[6], o[7], u), v), t)
}
#[inline(always)] pub fn n2(x: f32, y: f32, s: u32) -> f32 { pn(x, y, (s % 17) as f32 * 0.37 + 0.31, s, 0) }
/// Rounded lumps with sharp creases between them: mean near zero, about -0.9 to 1.6.
#[inline(always)] pub fn lump(n: f32) -> f32 { let a = n.abs(); 1.45 * (a * a + 0.004).sqrt() - 0.98 }
pub struct Tile { pub n: usize, pub v: Vec<f32> }
impl Tile {
    pub fn new(n: usize) -> Tile {
        let mut v = vec![0f32; n * n * n]; crate::par(v.chunks_mut(n * n), |k, c| for j in 0..n { for i in 0..n {
            let f = |p: i32, s: u32| { let m = p as f32 / n as f32; pn(i as f32 * m, j as f32 * m, k as f32 * m, s, p) };
            let w = 0.35 * f(4, 9); let l = |p: i32, s: u32| { let m = p as f32 / n as f32; lump(pn(i as f32 * m + w, j as f32 * m - w, k as f32 * m + 0.5 * w, s, p)) };
            c[j * n + i] = 0.62 * l(4, 1) + 0.42 * l(8, 2) + 0.28 * l(17, 3) + 0.18 * l(35, 4) + 0.30 * f(6, 5) } });
        let m = v.iter().map(|x| *x as f64).sum::<f64>() / v.len() as f64; let s = (v.iter().map(|x| (*x as f64 - m).powi(2)).sum::<f64>() / v.len() as f64).sqrt(); for x in v.iter_mut() { *x = ((*x as f64 - m) / s) as f32 } Tile { n, v }
    }
    #[inline(always)] pub fn at(&self, x: f32, y: f32, z: f32) -> f32 {
        let n = self.n as f32; let (x, y, z) = ((x - x.floor()) * n, (y - y.floor()) * n, (z - z.floor()) * n); let m = self.n - 1; let (i, j, k) = (x as usize, y as usize, z as usize); let (a, b, c) = (x - i as f32, y - j as f32, z - k as f32);
        let (i, j, k) = (i & m, j & m, k & m); let (i1, j1, k1) = ((i + 1) & m, (j + 1) & m, (k + 1) & m); let t = |i: usize, j: usize, k: usize| self.v[(k * self.n + j) * self.n + i];
        let l = |p: f32, q: f32, t: f32| p + (q - p) * t; l(l(l(t(i, j, k), t(i1, j, k), a), l(t(i, j1, k), t(i1, j1, k), a), b), l(l(t(i, j, k1), t(i1, j, k1), a), l(t(i, j1, k1), t(i1, j1, k1), a), b), c)
    }
}
