//! Clouds and light inside a gas giant: round planet, layered gas, haze, three cloud decks, storms, what falls, lightning and the gas's own heat. giant-descent/ of cloud/giant-descent as it is, but
//! for threads, which a browser has not, and for its march, which is body/deep/march.wgsl. The engine comes in by door.rs: it takes the decks in cells twice as wide, and of the fine ones the blocks a ray meets.
#![allow(clippy::all)]
//! Frame: x east, y north, z up at the site under the camera's path; lengths km. Fields are nested blocks (volume.rs), light is nested grids (light.rs).
pub mod door; pub mod light; pub mod noise; pub mod volume;
use light::*; use std::{cell::RefCell, collections::HashMap}; use volume::*;
pub type V = [f32; 8];
#[inline(always)] pub fn add(a: &V, b: &V) -> V { let mut o = *a; for i in 0..8 { o[i] += b[i] } o }
#[inline(always)] pub fn mul(a: &V, b: &V) -> V { let mut o = *a; for i in 0..8 { o[i] *= b[i] } o }
#[inline(always)] pub fn scl(a: &V, b: f32) -> V { let mut o = *a; for i in 0..8 { o[i] *= b } o }
/// exp(-x) for x >= 0, within 2e-7 relative to one.
#[inline(always)] pub fn expn(x: &V) -> V { let mut o = [0f32; 8]; for i in 0..8 { let y = (-x[i]).max(-80.) * 1.442695; let f = y.floor(); let t = (y - f) * 0.6931472; let p = 1. + t * (1. + t * (0.5 + t * (0.16666667 + t * (0.041666667 + t * (0.008333333 + t * 0.0013888889))))); o[i] = p * f32::from_bits((((f as i32) + 127) as u32) << 23) } o }
pub struct Raw<T>(pub *mut T); unsafe impl<T> Sync for Raw<T> {} unsafe impl<T> Send for Raw<T> {}
/// Pieces one after the other; each is written alone, so on threads they would be the same.
pub fn par<T: Send, F: Fn(usize, &mut [T]) + Sync>(it: std::slice::ChunksMut<T>, f: F) { for (i, c) in it.enumerate() { f(i, c) } }
/// Height to layer number, through a fine even table.
pub fn inverse(zs: &[f32]) -> (Vec<f32>, f32, f32) { let n = 4096; let (a, b) = (zs[0], zs[zs.len() - 1]); let d = (b - a) / (n - 1) as f32; let mut k = 0; let v = (0..n).map(|i| { let z = a + d * i as f32; while k + 2 < zs.len() && zs[k + 1] < z { k += 1 } k as f32 + (z - zs[k]) / (zs[k + 1] - zs[k]) }).collect(); (v, a, 1. / d) }
#[inline(always)] pub fn findz(inv: &[f32], z0: f32, dzi: f32, z: f32) -> f32 { let t = ((z - z0) * dzi).clamp(0., inv.len() as f32 - 1.001); let i = t as usize; let f = t - i as f32; inv[i] * (1. - f) + inv[i + 1] * f }
#[derive(Clone, Copy, Default)] pub struct Row { pub sca: V, pub abs: V, pub pl: V, pub hs: V, pub ha: V, pub dye: V, pub dnu: f32, pub nu: f32 }
#[derive(Clone, Copy, Default)] pub struct Spec { pub ss: V, pub sa: V, pub gr: f32, pub full: f32 }          // forward peak folded in; full: true extinction per scaled extinction
#[derive(Default)] pub struct Ring { pub r0: f64, pub dr: f64, pub tau: Vec<f32> }
pub struct Scene { pub u: f32, pub rp: f64, pub sun: [f64; 3], pub pole: [f64; 3], pub e: V, pub bolt: V, pub rows: Vec<Row>, pub rz0: f32, pub rdz: f32, pub haze_g: f32, pub sp: [Spec; 4], pub shape: Shape, pub lv: Vec<Level>, pub lm: Vec<Lamp>, pub ring: Ring, pub ctop: f32, pub cbot: f32, pub fine: Vec<(Level, Laid)>, pub got: Vec<HashMap<u32, Box<[[u8; 4]; 512]>>>, pub suns: Vec<Suns> }
/// The star's light at the old spacing, in blocks of 4 places each way, worked out where it is first read.
pub struct Suns { pub g: Lamp, pub v: RefCell<HashMap<u32, Box<[V; 64]>>> }
// One thread: a browser's worker has no other.
unsafe impl Sync for Scene {}
pub fn dot(a: &[f64; 3], b: &[f64; 3]) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
impl Scene {
    #[inline(always)] pub fn row(&self, z: f32) -> Row { let t = ((z - self.rz0) / self.rdz).clamp(0., self.rows.len() as f32 - 1.001); let i = t as usize; let f = t - i as f32; let (a, b) = (&self.rows[i], &self.rows[i + 1]); let l = |p: &V, q: &V| { let mut o = *p; for i in 0..8 { o[i] += f * (q[i] - p[i]) } o };
        Row { sca: l(&a.sca, &b.sca), abs: l(&a.abs, &b.abs), pl: l(&a.pl, &b.pl), hs: l(&a.hs, &b.hs), ha: l(&a.ha, &b.ha), dye: l(&a.dye, &b.dye), dnu: a.dnu + f * (b.dnu - a.dnu), nu: a.nu } }
    /// Planet-centred place of a point given by its distances along the ground from the site.
    pub fn place(&self, x: f64, y: f64, z: f64) -> [f64; 3] { let d = (x * x + y * y).sqrt(); let a = d / self.rp; let s = if d > 1e-9 { a.sin() / d } else { 1. / self.rp }; let r = self.rp + z; [x * s * r, y * s * r, a.cos() * r] }
    #[inline(always)] pub fn local(&self, p: &[f64; 3]) -> (f32, f32, f32) { let r = dot(p, p).sqrt(); let (e, n, w) = (p[0] / r, p[1] / r, p[2] / r); let q2 = e * e + n * n; let k = if w > 0.97 { 1. + q2 / 6. + 0.075 * q2 * q2 } else { let q = q2.sqrt().max(1e-12); q.atan2(w) / q }; ((self.rp * k * e) as f32, (self.rp * k * n) as f32, (r - self.rp) as f32) }
    #[inline(always)] pub fn turn(&self, p: &[f64; 3], d: &[f64; 3]) -> [f32; 3] { let r = dot(p, p).sqrt(); let u = [p[0] / r, p[1] / r, p[2] / r]; let k = u[0]; let mut e = [1. - k * u[0], -k * u[1], -k * u[2]]; let m = dot(&e, &e).sqrt().max(1e-9); for a in e.iter_mut() { *a /= m } let n = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]]; [dot(d, &e) as f32, dot(d, &n) as f32, dot(d, &u) as f32] }
    pub fn sunat(&self, x: f64, y: f64) -> [f32; 3] { self.turn(&self.place(x, y, 0.), &self.sun) }
    #[inline(always)] pub fn pageat(&self, l: usize, x: f32, y: f32) -> [f32; PC] { let v = &self.lv[l]; let h = 0.5 * v.n as f32; let m = v.n as f32 - 1.001; let gx = (x / v.cell + h - 0.5).clamp(0., m); let gy = (y / v.cell + h - 0.5).clamp(0., m); let (i, j) = (gx as usize, gy as usize); let (a, b) = (gx - i as f32, gy - j as f32); let o = j * v.n + i; let mut r = [0f32; PC]; for (q, w) in [(o, (1. - a) * (1. - b)), (o + 1, a * (1. - b)), (o + v.n, (1. - a) * b), (o + v.n + 1, a * b)] { for k in 0..PC { r[k] += w * v.page[q][k] } } r }
    /// Cube root of density of the four kinds, filtered.
    #[inline(always)] pub fn code(&self, l: usize, x: f32, y: f32, z: f32) -> [f32; 4] {
        let v = &self.lv[l]; if z <= v.zs[0] || z >= v.zs[v.nz - 1] { return [0.; 4] } let h = 0.5 * v.n as f32; let m = v.n as f32 - 1.001; let gx = (x / v.cell + h - 0.5).clamp(0., m); let gy = (y / v.cell + h - 0.5).clamp(0., m); let gz = findz(&v.inv, v.z0, v.dzi, z).clamp(0., v.nz as f32 - 1.001);
        let (i, j, k) = (gx as usize, gy as usize, gz as usize); let (a, b, c) = (gx - i as f32, gy - j as f32, gz - k as f32); let o = (j * v.n + i) * v.nz + k; let (sx, sy) = (v.nz, v.n * v.nz); let mut r = [0f32; 4];
        for (q, w) in [(o, (1. - a) * (1. - b)), (o + sx, a * (1. - b)), (o + sy, (1. - a) * b), (o + sx + sy, a * b)] { let (p, t) = (&v.v[q], &v.v[q + 1]); for m in 0..4 { r[m] += w * (p[m] as f32 * (1. - c) + t[m] as f32 * c) } } for m in 0..4 { r[m] /= 255. } r }
    /// Width of a level's cells, and how many lie along a side: the fine ones, once they can be asked for.
    #[inline(always)] pub fn cell(&self, l: usize) -> f32 { self.fine.get(l).map_or(self.lv[l].cell, |f| f.0.cell) }
    #[inline(always)] pub fn side(&self, l: usize) -> usize { self.fine.get(l).map_or(self.lv[l].n, |f| f.0.n) }
    /// As `code`, from the fine cells of the blocks that are here; None where one is missing. A block that was asked for and holds nothing is here too.
    fn code_fine(&self, l: usize, x: f32, y: f32, z: f32) -> Option<[f32; 4]> {
        let (v, _) = self.fine.get(l)?; let got = &self.got[l]; if got.is_empty() { return None } if z <= v.zs[0] || z >= v.zs[v.nz - 1] { return Some([0.; 4]) } let h = 0.5 * v.n as f32; let m = v.n as f32 - 1.001; let gx = (x / v.cell + h - 0.5).clamp(0., m); let gy = (y / v.cell + h - 0.5).clamp(0., m); let gz = findz(&v.inv, v.z0, v.dzi, z).clamp(0., v.nz as f32 - 1.001);
        let (i, j, k) = (gx as usize, gy as usize, gz as usize); let (a, b, c) = (gx - i as f32, gy - j as f32, gz - k as f32); let (n, bz) = (v.n.div_ceil(OB), v.nz.div_ceil(OB)); let mut r = [0f32; 4]; let mut was = u32::MAX; let mut at = None;
        for q in 0..8 { let (di, dj, dk) = (q & 1, q >> 1 & 1, q >> 2); let (x, y, z) = (i + di, j + dj, k + dk); let id = (((y / OB) * n + x / OB) * bz + z / OB) as u32; if id != was { was = id; at = Some(got.get(&id)?) } let e = &at.unwrap()[(z % OB * OB + y % OB) * OB + x % OB]; let w = (if di > 0 { a } else { 1. - a }) * (if dj > 0 { b } else { 1. - b }) * (if dk > 0 { c } else { 1. - c }); for t in 0..4 { r[t] += w * e[t] as f32 / 255. } } Some(r) }
    /// Star light at the old spacing.
    pub fn sunny(&self, l: usize, x: f32, y: f32, z: f32) -> V { let q = &self.suns[l]; let c = q.g.corners(x, y, z); let mut o = [0f32; 8]; let (n, nz) = (q.g.n, q.g.nz); for k in 0..8 { let i = c.0[k]; let v = self.sun_at(l, i / nz % n, i / nz / n, i % nz); for b in 0..8 { o[b] += c.1[k] * v[b] } } o }
    pub fn sun_at(&self, l: usize, a: usize, b: usize, k: usize) -> V { let q = &self.suns[l]; let (n, nz) = (q.g.n, q.g.nz); let id = (((b / 4) * n.div_ceil(4) + a / 4) * nz.div_ceil(4) + k / 4) as u32; let at = ((b % 4) * 4 + a % 4) * 4 + k % 4;
        if let Some(v) = q.v.borrow().get(&id) { let e = v[at]; if e[0] >= 0. { return e } } let e = self.beam(self.place(q.g.xy(a) as f64, q.g.xy(b) as f64, q.g.zs[k] as f64), l); q.v.borrow_mut().entry(id).or_insert_with(|| Box::new([[-1.; 8]; 64]))[at] = e; e }
    #[inline(always)] pub fn voxel(&self, l: usize, x: f32, y: f32, z: f32) -> [f32; 4] { let mut c = match self.code_fine(l, x, y, z) { Some(c) => c, None => self.code(l, x, y, z) }; for m in 0..4 { c[m] = c[m] * c[m] * c[m] } c }
    /// Finest block that covers a place and is not much finer than what one pixel sees, and the share the next wider one has in it: a true cross-fade.
    #[inline(always)] pub fn pick(&self, x: f32, y: f32, fp: f32, from: usize) -> (usize, f32) { let d = x.abs().max(y.abs()); let last = self.lv.len() - 1; for l in from..last { let v = &self.lv[l]; let (a, w) = if v.cell > 4. * self.u { (0.24, 0.24) } else { (0.36, 0.12) }; let f = ((d / (v.n as f32 * v.cell) - a) / w).max((fp / v.cell - 0.9) / 0.9); if f < 1. { return (l, f.max(0.)) } } (last, 0.) }
    #[inline(always)] pub fn empty(&self, l: usize, x: f32, y: f32, z: f32) -> bool { let v = &self.lv[l]; let h = 0.5 * v.n as f32; let gx = (x / v.cell + h).clamp(0., v.n as f32 - 1.) as usize / OB; let gy = (y / v.cell + h).clamp(0., v.n as f32 - 1.) as usize / OB; let gz = findz(&v.inv, v.z0, v.dzi, z) as usize / OB; let (b, bz) = (v.n.div_ceil(OB), v.nz.div_ceil(OB)); v.occ[(gy * b + gx) * bz + gz.min(bz - 1)] == 0 }
    /// Way along d (local axes) to the end of the empty block a point lies in.
    #[inline(always)] pub fn leave(&self, l: usize, x: f32, y: f32, z: f32, d: &[f32; 3]) -> f32 { let v = &self.lv[l]; let h = 0.5 * v.n as f32; let dz = (v.zs[v.nz - 1] - v.zs[0]) / (v.nz - 1) as f32; let mut o = f32::MAX; for (g, k, c) in [(x / v.cell + h, d[0], v.cell), (y / v.cell + h, d[1], v.cell), ((z - v.zs[0]) / dz, d[2], dz)] { let b = OB as f32; let i = (g / b).floor() * b; let t = if k > 1e-5 { (i + b - g) * c / k } else if k < -1e-5 { (g - i) * c / -k } else { f32::MAX }; o = o.min(t) } o.max(0.) }
    pub fn ringshade(&self, p: &[f64; 3]) -> f32 { if self.ring.tau.is_empty() { return 1. } let (h, m) = (dot(p, &self.pole), dot(&self.sun, &self.pole)); let t = -h / m; if t <= 0. { return 1. } let q = [p[0] + t * self.sun[0], p[1] + t * self.sun[1], p[2] + t * self.sun[2]]; let r = dot(&q, &q).sqrt() / self.rp; let k = (r - self.ring.r0) / self.ring.dr; if k < 0. || k >= self.ring.tau.len() as f64 - 1. { return 1. } (-self.ring.tau[k as usize] / m.abs() as f32).exp() }
    /// Star light left at a place, forward peak still in it.
    pub fn beam(&self, p: [f64; 3], l: usize) -> V {
        let top = self.rz0 + self.rdz * (self.rows.len() as f32 - 1.); let mut t = [0f32; 8]; let mut q = p; let s = self.sun; let mut ds = 0.6 * self.cell(l).min(1.6 * self.u).max(0.5 * self.u); let mut lc = l;
        for it in 0..400 { let r2 = dot(&q, &q); let (x, y, z) = self.local(&q); if z > top { break } if z < self.rz0 { return [0.; 8] } let up = dot(&q, &s) / r2.sqrt(); let mut h = if it == 0 { 0.7 * ds } else { ds };
            let inc = z < self.ctop && z > self.cbot; let cap = if inc { (2.2 * self.u / up.abs().max(0.05) as f32).min((1.2 * self.cell(lc)).max(6. * self.u)) } else { (10. * self.u).max(0.15 * (z - self.ctop).max(self.cbot - z)) / up.abs().max(0.08) as f32 }; h = h.min(cap);
            if !inc && z < self.cbot && up > 0. { h = h.min((self.cbot - z) / up as f32 + 0.3 * self.u) }
            lc = self.pick(x, y, 0., l).0; let g = self.row(z); let pg = self.pageat(lc, x, y); let c = if inc { self.voxel(lc, x, y, z) } else { [0.; 4] };
            for b in 0..8 { let mut e = g.sca[b] + g.abs[b] + (g.hs[b] + g.ha[b]) * pg[7] + g.dye[b] * pg[4]; for m in 0..4 { e += c[m] * (self.sp[m].ss[b] + self.sp[m].sa[b]) } t[b] += e * h } if t[4] > 40. { return [0.; 8] }
            for a in 0..3 { q[a] += h as f64 * s[a] } ds = (h * 1.13).max(ds) }
        scl(&expn(&t), self.ringshade(&p)) }
}
