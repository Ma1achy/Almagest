//! Small maths: vectors, turns, chance, noise. Lengths are millimetres everywhere in this crate.
#![allow(dead_code)]
use std::ops::*;
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct V(pub f32, pub f32, pub f32);
pub const UP: V = V(0.0, 0.0, 1.0);
impl Add for V { type Output = V; #[inline] fn add(self, o: V) -> V { V(self.0 + o.0, self.1 + o.1, self.2 + o.2) } }
impl Sub for V { type Output = V; #[inline] fn sub(self, o: V) -> V { V(self.0 - o.0, self.1 - o.1, self.2 - o.2) } }
impl Mul<f32> for V { type Output = V; #[inline] fn mul(self, k: f32) -> V { V(self.0 * k, self.1 * k, self.2 * k) } }
impl Mul<V> for V { type Output = V; #[inline] fn mul(self, o: V) -> V { V(self.0 * o.0, self.1 * o.1, self.2 * o.2) } }
impl Neg for V { type Output = V; #[inline] fn neg(self) -> V { V(-self.0, -self.1, -self.2) } }
impl AddAssign for V { #[inline] fn add_assign(&mut self, o: V) { *self = *self + o } }
impl V {
    #[inline] pub fn dot(self, o: V) -> f32 { self.0 * o.0 + self.1 * o.1 + self.2 * o.2 }
    #[inline] pub fn cross(self, o: V) -> V { V(self.1 * o.2 - self.2 * o.1, self.2 * o.0 - self.0 * o.2, self.0 * o.1 - self.1 * o.0) }
    #[inline] pub fn len(self) -> f32 { self.dot(self).sqrt() }
    #[inline] pub fn unit(self) -> V { let l = self.len(); if l > 1e-20 { self * (1.0 / l) } else { UP } }
    #[inline] pub fn max(self) -> f32 { self.0.max(self.1).max(self.2) }
    #[inline] pub fn all(x: f32) -> V { V(x, x, x) }
    #[inline] pub fn get(self, i: usize) -> f32 { match i { 0 => self.0, 1 => self.1, _ => self.2 } }
    #[inline] pub fn exp(self) -> V { V(self.0.exp(), self.1.exp(), self.2.exp()) }
    #[inline] pub fn lo(self, o: V) -> V { V(self.0.min(o.0), self.1.min(o.1), self.2.min(o.2)) }
    #[inline] pub fn hi(self, o: V) -> V { V(self.0.max(o.0), self.1.max(o.1), self.2.max(o.2)) }
}
#[inline] pub fn v(x: f32, y: f32, z: f32) -> V { V(x, y, z) }
#[inline] pub fn mix(a: f32, b: f32, t: f32) -> f32 { a + (b - a) * t }
#[inline] pub fn mixv(a: V, b: V, t: f32) -> V { a + (b - a) * t }
#[inline] pub fn sat(x: f32) -> f32 { x.clamp(0.0, 1.0) }
#[inline] pub fn smooth(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); t * t * (3.0 - 2.0 * t) }
pub const PI: f32 = std::f32::consts::PI;
pub const TAU: f32 = std::f32::consts::TAU;
/// Two directions square to n.
#[inline] pub fn basis(n: V) -> (V, V) { let s = if n.2 >= 0.0 { 1.0 } else { -1.0 }; let a = -1.0 / (s + n.2); let b = n.0 * n.1 * a; (V(1.0 + s * n.0 * n.0 * a, s * b, -s * n.0), V(b, s + n.1 * n.1 * a, -n.1)) }
/// A turn with a size and a place: columns x, y, z and the origin.
#[derive(Clone, Copy, Debug)]
pub struct M { pub x: V, pub y: V, pub z: V, pub o: V }
impl M {
    pub const ID: M = M { x: V(1.0, 0.0, 0.0), y: V(0.0, 1.0, 0.0), z: V(0.0, 0.0, 1.0), o: V(0.0, 0.0, 0.0) };
    #[inline] pub fn p(&self, a: V) -> V { self.x * a.0 + self.y * a.1 + self.z * a.2 + self.o }
    #[inline] pub fn d(&self, a: V) -> V { self.x * a.0 + self.y * a.1 + self.z * a.2 }
    pub fn at(o: V) -> M { M { o, ..M::ID } }
    /// z along `up`, turned by `spin` about it, scaled by `s`.
    pub fn stand(o: V, up: V, spin: f32, s: f32) -> M { let z = up.unit(); let (a, b) = basis(z); let (c, q) = (spin.cos(), spin.sin()); M { x: (a * c + b * q) * s, y: (b * c - a * q) * s, z: z * s, o } }
    pub fn then(&self, b: &M) -> M { M { x: b.d(self.x), y: b.d(self.y), z: b.d(self.z), o: b.p(self.o) } }
    pub fn scale(&self) -> f32 { self.x.len() }
    /// Inverse for a turn with one size in all directions, or any affine map.
    pub fn inv(&self) -> M { let c = self.y.cross(self.z); let d = 1.0 / self.x.dot(c); let (r0, r1, r2) = (c * d, self.z.cross(self.x) * d, self.x.cross(self.y) * d); let m = M { x: V(r0.0, r1.0, r2.0), y: V(r0.1, r1.1, r2.1), z: V(r0.2, r1.2, r2.2), o: V::default() }; M { o: -m.d(self.o), ..m } }
}
/// Chance: a small counter generator, the same on every machine.
#[derive(Clone)]
pub struct Rng(u64);
impl Rng {
    pub fn new(a: u64, b: u64) -> Rng { let mut r = Rng(a.wrapping_mul(0x9E3779B97F4A7C15) ^ b.wrapping_mul(0xD1B54A32D192ED03) ^ 0x5851F42D4C957F2D); r.n(); r.n(); r }
    #[inline] pub fn n(&mut self) -> u64 { self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15); let mut z = self.0; z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9); z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB); z ^ (z >> 31) }
    #[inline] pub fn u(&mut self) -> f32 { (self.n() >> 40) as f32 / 16777216.0 }
    #[inline] pub fn r(&mut self, a: f32, b: f32) -> f32 { a + (b - a) * self.u() }
    /// Bell-shaped, mean 0, spread 1.
    pub fn g(&mut self) -> f32 { let a = (1.0 - self.u()).max(1e-9); (-2.0 * a.ln()).sqrt() * (TAU * self.u()).cos() }
}
#[inline] pub fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 { let mut h = (x as u32).wrapping_mul(0x8da6b343) ^ (y as u32).wrapping_mul(0xd8163841) ^ (z as u32).wrapping_mul(0xcb1ab31f) ^ s.wrapping_mul(0x9e3779b1); h ^= h >> 15; h = h.wrapping_mul(0x2c1b3c6d); h ^= h >> 12; h = h.wrapping_mul(0x297a2d39); h ^ (h >> 15) }
#[inline] pub fn hu(x: i32, y: i32, z: i32, s: u32) -> f32 { (hash(x, y, z, s) >> 8) as f32 / 16777216.0 }
/// Gradient noise, about -1 to 1, mean 0.
#[inline] pub fn noise(p: V) -> f32 {
    let (i, j, k) = (p.0.floor(), p.1.floor(), p.2.floor()); let (x, y, z) = (p.0 - i, p.1 - j, p.2 - k); let (i, j, k) = (i as i32, j as i32, k as i32);
    let f = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0); let (u, w, q) = (f(x), f(y), f(z));
    let g = |a: i32, b: i32, c: i32| { let h = hash(i + a, j + b, k + c, 7) & 15; let (x, y, z) = (x - a as f32, y - b as f32, z - c as f32); let s = if h < 8 { x } else { y }; let t = if h < 4 { y } else if h == 12 || h == 14 { x } else { z }; (if h & 1 == 0 { s } else { -s }) + (if h & 2 == 0 { t } else { -t }) };
    mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), w), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), w), q)
}
pub fn fbm(p: V, n: usize) -> f32 { let (mut a, mut s, mut q) = (0.5, 0.0, p); for _ in 0..n { s += a * noise(q); a *= 0.5; q = q * 2.03 + V(17.1, 9.2, 5.7) } s }
/// Folded noise: sharp crests, as in torn and cracked things. 0 to 1.
pub fn ridge(p: V, n: usize) -> f32 { let (mut a, mut s, mut t, mut q) = (0.5, 0.0, 0.0, p); for _ in 0..n { s += a * (1.0 - noise(q).abs() * 1.6).max(0.0); t += a; a *= 0.5; q = q * 2.07 + V(3.1, 11.2, 7.7) } s / t }
/// Cells on a plane: distance to the nearest seed, distance to the wall between the two nearest, and the cell's own number.
pub fn cells(x: f32, y: f32, s: u32, jit: f32) -> (f32, f32, u32) {
    let (i, j) = (x.floor() as i32, y.floor() as i32); let mut b = [(9e9f32, 0f32, 0f32, 0u32); 2];
    for q in -2..3 { for p in -2..3 { let (a, c) = (i + p, j + q); let (u, w) = (a as f32 + 0.5 + jit * (hu(a, c, 1, s) - 0.5) - x, c as f32 + 0.5 + jit * (hu(a, c, 2, s) - 0.5) - y); let d = u * u + w * w; if d < b[0].0 { b[1] = b[0]; b[0] = (d, u, w, hash(a, c, 3, s)) } else if d < b[1].0 { b[1] = (d, u, w, hash(a, c, 3, s)) } } }
    let (dx, dy) = (b[1].1 - b[0].1, b[1].2 - b[0].2); let l = (dx * dx + dy * dy).sqrt().max(1e-6); (b[0].0.sqrt(), ((b[0].1 + b[1].1) * dx + (b[0].2 + b[1].2) * dy) * 0.5 / l, b[0].3)
}
/// The same work for many things, one after another: a worker of the page has one thread.
#[cfg(target_arch = "wasm32")] pub fn par<T: Send, R: Send>(a: Vec<T>, f: impl Fn(T) -> R + Sync) -> Vec<R> { a.into_iter().map(f).collect() }
/// The same work for many things, on four threads, answers in order.
#[cfg(not(target_arch = "wasm32"))] pub fn par<T: Send, R: Send>(a: Vec<T>, f: impl Fn(T) -> R + Sync) -> Vec<R> { let n = a.len(); let q = std::sync::Mutex::new(a.into_iter().enumerate().rev().collect::<Vec<_>>()); let o: std::sync::Mutex<Vec<Option<R>>> = std::sync::Mutex::new((0..n).map(|_| None).collect()); std::thread::scope(|s| { for _ in 0..4 { s.spawn(|| loop { let Some((i, x)) = q.lock().unwrap().pop() else { break }; let r = f(x); o.lock().unwrap()[i] = Some(r) }); } }); o.into_inner().unwrap().into_iter().map(|x| x.unwrap()).collect() }
