//! Meshes in millimetres and the small tools round them.
use crate::{bvh::*, m::*};
/// What the skin holds at a point. Stuff, not colour: `shade.rs` turns it into light of any band.
#[derive(Clone, Copy, Debug)]
pub struct Stuff {
    pub mel: f32,   // dark pigment above and below the mirror cells, optical depth at 550 nm for one pass
    pub yel: f32,   // yellow and red pigment (pteridines, carotenoids), optical depth at 465 nm
    pub red: f32,   // share of that pigment that is red
    pub blue: f32,  // share of the light the crystal cells send back in a band, 0 .. 1
    pub peak: f32,  // middle of that band, nm
    pub soft: f32,  // 0 horn .. 1 soft skin between scales
    pub rough: f32,
    pub thin: f32,  // 0 thick body .. 1 a web or a scale's free edge, light goes through
}
impl Default for Stuff { fn default() -> Self { Stuff { mel: 0.3, yel: 0.3, red: 0.2, blue: 0.2, peak: 540.0, soft: 0.0, rough: 0.38, thin: 0.0 } } }
impl Stuff {
    pub fn pack(&self) -> [f32; 8] { [self.mel, self.yel, self.red, self.blue, self.peak, self.soft, self.rough, self.thin] }
    pub fn from(a: [f32; 8]) -> Stuff { Stuff { mel: a[0], yel: a[1], red: a[2], blue: a[3], peak: a[4], soft: a[5], rough: a[6], thin: a[7] } }
    pub fn mix(&self, o: &Stuff, t: f32) -> Stuff { let (a, b) = (self.pack(), o.pack()); let mut c = [0.0; 8]; for i in 0..8 { c[i] = a[i] + (b[i] - a[i]) * t; } Stuff::from(c) }
}
/// kind of surface: which rule in `shade.rs` answers for it
#[derive(Clone, Copy, PartialEq, Debug)] pub enum Kind { Hide, Eye, Claw, Rock, Leaf, Soil, Water, Grey, Tongue }
#[derive(Clone)]
pub struct Mesh { pub kind: Kind, pub pos: Vec<V>, pub nrm: Vec<V>, pub stuff: Vec<Stuff>, pub uv: Vec<[f32; 2]>, pub tri: Vec<[u32; 3]> }
impl Mesh {
    pub fn new(kind: Kind) -> Mesh { Mesh { kind, pos: vec![], nrm: vec![], stuff: vec![], uv: vec![], tri: vec![] } }
    pub fn put(&mut self, p: V, n: V, s: Stuff, uv: [f32; 2]) -> u32 { self.pos.push(p); self.nrm.push(n); self.stuff.push(s); self.uv.push(uv); self.pos.len() as u32 - 1 }
    pub fn join(&mut self, o: &Mesh) { let b = self.pos.len() as u32; self.pos.extend(&o.pos); self.nrm.extend(&o.nrm); self.stuff.extend(&o.stuff); self.uv.extend(&o.uv); self.tri.extend(o.tri.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b])); }
    pub fn box3(&self) -> Box3 { let mut b = Box3::NONE; for p in &self.pos { b.pt(*p); } b }
    /// Normals from the faces, weighted by area, turned to the side the winding gives.
    pub fn normals(&mut self) { let mut n = vec![V::all(0.0); self.pos.len()]; for t in &self.tri { let (a, b, c) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]); let f = (b - a).cross(c - a); for k in t { n[*k as usize] += f; } } self.nrm = n.into_iter().map(|v| v.unit()).collect(); }
    /// A grid of nu x nv points already put in rows of nv.
    pub fn weave(&mut self, base: u32, nu: u32, nv: u32, round: bool) { for i in 0..nu - 1 { for j in 0..if round { nv } else { nv - 1 } { let k = (j + 1) % nv; let (a, b, c, d) = (base + i * nv + j, base + (i + 1) * nv + j, base + (i + 1) * nv + k, base + i * nv + k); self.tri.push([a, b, c]); self.tri.push([a, c, d]); } } }
    /// Volume inside, for a closed mesh (mm3).
    pub fn volume(&self) -> f64 { self.tri.iter().map(|t| { let (a, b, c) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]); a.dot(b.cross(c)) as f64 / 6.0 }).sum::<f64>().abs() }
}
/// Points in boxes, for "what is near here".
pub struct Grid { cell: f32, map: std::collections::HashMap<(i32, i32, i32), Vec<u32>> }
impl Grid {
    fn key(&self, p: V) -> (i32, i32, i32) { ((p.0 / self.cell).floor() as i32, (p.1 / self.cell).floor() as i32, (p.2 / self.cell).floor() as i32) }
    pub fn new(cell: f32) -> Grid { Grid { cell, map: Default::default() } }
    /// Item i reaches r round p: it is listed in every box it may matter to, so a query reads one box.
    pub fn add(&mut self, i: u32, p: V, r: f32) { let (a, b) = (self.key(p - V::all(r)), self.key(p + V::all(r))); for x in a.0..=b.0 { for y in a.1..=b.1 { for z in a.2..=b.2 { self.map.entry((x, y, z)).or_default().push(i); } } } }
    pub fn at(&self, p: V) -> &[u32] { self.map.get(&self.key(p)).map(|v| &v[..]).unwrap_or(&[]) }
}
/// Work shared out over the cores, results in order.
pub fn each<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    if cfg!(target_arch = "wasm32") { return (0..n).map(f).collect(); }
    let next = std::sync::atomic::AtomicUsize::new(0); let step = (n / 256).max(1); let mut all: Vec<(usize, Vec<T>)> = std::thread::scope(|s| { let h: Vec<_> = (0..4).map(|_| s.spawn(|| { let mut o = vec![]; loop { let a = next.fetch_add(step, std::sync::atomic::Ordering::Relaxed); if a >= n { break; } o.push((a, (a..(a + step).min(n)).map(&f).collect::<Vec<T>>())); } o })).collect(); h.into_iter().flat_map(|h| h.join().unwrap()).collect() }); all.sort_by_key(|x| x.0); all.into_iter().flat_map(|x| x.1).collect()
}
/// Even curve through points: Catmull-Rom, spaced by length.
pub fn curve(p: &[V], n: usize) -> Vec<V> {
    if p.len() == 2 { return (0..=n).map(|i| mix(p[0], p[1], i as f32 / n as f32)).collect(); }
    let g = |i: i32| -> V { let l = p.len() as i32; if i < 0 { p[0] * 2.0 - p[1] } else if i >= l { p[l as usize - 1] * 2.0 - p[l as usize - 2] } else { p[i as usize] } };
    let m = 12 * (p.len() - 1); let raw: Vec<V> = (0..=m).map(|i| { let x = i as f32 / 12.0; let k = (x.floor() as i32).min(p.len() as i32 - 2); let t = x - k as f32; let (a, b, c, d) = (g(k - 1), g(k), g(k + 1), g(k + 2));
        // centripetal spacing keeps short and long pieces beside each other from making loops
        let (t1, t2, t3) = { let q = |u: V, v: V| (u - v).len().max(1e-6).sqrt(); let t1 = q(a, b); let t2 = t1 + q(b, c); (t1, t2, t2 + q(c, d)) }; let s = t1 + (t2 - t1) * t; let l = |u: V, v: V, x: f32, y: f32| u * ((y - s) / (y - x)) + v * ((s - x) / (y - x)); let (a1, a2, a3) = (l(a, b, 0.0, t1), l(b, c, t1, t2), l(c, d, t2, t3)); let (b1, b2) = (l(a1, a2, 0.0, t2), l(a2, a3, t1, t3)); l(b1, b2, t1, t2) }).collect();
    even(&raw, n)
}
pub fn length(p: &[V]) -> f32 { p.windows(2).map(|w| (w[1] - w[0]).len()).sum() }
/// The same line with n equal steps.
pub fn even(p: &[V], n: usize) -> Vec<V> { let all = length(p); let mut o = Vec::with_capacity(n + 1); let mut k = 0; let mut s = 0.0; for i in 0..=n { let t = all * i as f32 / n as f32; loop { let l = (p[k + 1] - p[k]).len(); if s + l >= t || k + 2 >= p.len() { o.push(mix(p[k], p[k + 1], ((t - s) / l.max(1e-9)).min(1.0))); break; } s += l; k += 1; } } o }
/// A list of values read as an even curve that does not overshoot (monotone cubic between knots (x, y)).
pub fn knots(k: &[(f32, f32)], x: f32) -> f32 { let n = k.len(); if x <= k[0].0 { return k[0].1; } if x >= k[n - 1].0 { return k[n - 1].1; } let mut i = 0; while k[i + 1].0 < x { i += 1; } let d = |i: usize| (k[i + 1].1 - k[i].1) / (k[i + 1].0 - k[i].0); let m = |i: usize| { if i == 0 { d(0) } else if i == n - 1 { d(n - 2) } else { let (a, b) = (d(i - 1), d(i)); if a * b <= 0.0 { 0.0 } else { 2.0 * a * b / (a + b) } } }; let h = k[i + 1].0 - k[i].0; let t = (x - k[i].0) / h; let (t2, t3) = (t * t, t * t * t); (2.0 * t3 - 3.0 * t2 + 1.0) * k[i].1 + (t3 - 2.0 * t2 + t) * h * m(i) + (3.0 * t2 - 2.0 * t3) * k[i + 1].1 + (t3 - t2) * h * m(i + 1) }
