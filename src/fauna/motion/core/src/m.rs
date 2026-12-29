//! Vectors, turns, chance and curves. f64 throughout: this is the reference a shader is checked against.
use std::ops::*;
pub use crate::det::Det;
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct V(pub f64, pub f64, pub f64);
impl Add for V { type Output = V; fn add(self, o: V) -> V { V(self.0 + o.0, self.1 + o.1, self.2 + o.2) } }
impl Sub for V { type Output = V; fn sub(self, o: V) -> V { V(self.0 - o.0, self.1 - o.1, self.2 - o.2) } }
impl Mul<f64> for V { type Output = V; fn mul(self, k: f64) -> V { V(self.0 * k, self.1 * k, self.2 * k) } }
impl Neg for V { type Output = V; fn neg(self) -> V { V(-self.0, -self.1, -self.2) } }
impl AddAssign for V { fn add_assign(&mut self, o: V) { *self = *self + o } }
pub const O: V = V(0.0, 0.0, 0.0);
pub const X: V = V(1.0, 0.0, 0.0);
pub const Y: V = V(0.0, 1.0, 0.0);
pub const Z: V = V(0.0, 0.0, 1.0);
impl V {
    pub fn dot(self, o: V) -> f64 { self.0 * o.0 + self.1 * o.1 + self.2 * o.2 }
    pub fn cross(self, o: V) -> V { V(self.1 * o.2 - self.2 * o.1, self.2 * o.0 - self.0 * o.2, self.0 * o.1 - self.1 * o.0) }
    pub fn len(self) -> f64 { self.dot(self).sqrt() }
    pub fn unit(self) -> V { self * (1.0 / self.len().max(1e-12)) }
    pub fn flat(self) -> V { V(self.0, self.1, 0.0) }
    /// The part square to unit n.
    pub fn off(self, n: V) -> V { self - n * self.dot(n) }
}
/// Three columns: where x, y and z go. x forward, y left, z up.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct R(pub V, pub V, pub V);
impl R {
    pub const ONE: R = R(X, Y, Z);
    pub fn of(self, v: V) -> V { self.0 * v.0 + self.1 * v.1 + self.2 * v.2 }
    pub fn back(self, v: V) -> V { V(self.0.dot(v), self.1.dot(v), self.2.dot(v)) }
    pub fn then(self, o: R) -> R { R(self.of(o.0), self.of(o.1), self.of(o.2)) }
    pub fn about(k: V, a: f64) -> R { let t = |v: V| turn(v, k, a); R(t(X), t(Y), t(Z)) }
    /// Heading, then nose up (+), then left side up (+).
    pub fn euler(yaw: f64, pitch: f64, roll: f64) -> R { R::about(Z, yaw).then(R::about(Y, -pitch)).then(R::about(X, roll)) }
    /// Forward along f, up as near `up` as may be.
    pub fn look(f: V, up: V) -> R { let f = f.unit(); let mut y = up.cross(f); if y.len() < 1e-6 { y = X.cross(f); if y.len() < 1e-6 { y = Y } } let y = y.unit(); R(f, y, f.cross(y)) }
    /// The turn that takes the first way to the second by the shortest arc.
    pub fn arc(a: V, b: V) -> R { let (a, b) = (a.unit(), b.unit()); let k = a.cross(b); let s = k.len(); if s < 1e-9 { return if a.dot(b) > 0.0 { R::ONE } else { R::about(if a.0.abs() < 0.9 { a.cross(X) } else { a.cross(Y) }.unit(), PI) } } R::about(k * (1.0 / s), s.datan2(a.dot(b))) }
}
pub const PI: f64 = std::f64::consts::PI;
pub const TAU: f64 = 2.0 * PI;
pub fn turn(v: V, k: V, a: f64) -> V { let (s, c) = a.dsin_cos(); v * c + k.cross(v) * s + k * (k.dot(v) * (1.0 - c)) }
pub fn mix(a: f64, b: f64, t: f64) -> f64 { a + (b - a) * t }
pub fn mixv(a: V, b: V, t: f64) -> V { a + (b - a) * t }
pub fn sat(x: f64) -> f64 { x.clamp(0.0, 1.0) }
pub fn smooth(a: f64, b: f64, x: f64) -> f64 { let t = sat((x - a) / (b - a)); t * t * (3.0 - 2.0 * t) }
/// Smooth to the second derivative: no jump in force at either end.
pub fn ease(t: f64) -> f64 { let t = sat(t); t * t * t * (t * (6.0 * t - 15.0) + 10.0) }
pub fn frac(x: f64) -> f64 { x - x.floor() }
/// Angle brought to -pi .. pi.
pub fn wrap(a: f64) -> f64 { a - TAU * ((a + PI) / TAU).floor() }
/// Cubic through two places with their speeds.
pub fn hermite(a: V, va: V, b: V, vb: V, h: f64, s: f64) -> V { let (s2, s3) = (s * s, s * s * s); a * (2.0 * s3 - 3.0 * s2 + 1.0) + va * (h * (s3 - 2.0 * s2 + s)) + b * (3.0 * s2 - 2.0 * s3) + vb * (h * (s3 - s2)) }
pub fn hermite1(a: f64, va: f64, b: f64, vb: f64, h: f64, s: f64) -> f64 { hermite(V(a, 0.0, 0.0), V(va, 0.0, 0.0), V(b, 0.0, 0.0), V(vb, 0.0, 0.0), h, s).0 }
/// 64 well mixed bits (SplitMix64).
pub fn hash(a: u64, b: u64) -> u64 { let mut z = a.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ b.wrapping_add(0xD1B5_4A32_D192_ED03).wrapping_mul(0xBF58_476D_1CE4_E5B9); z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9); z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB); z ^ (z >> 31) }
/// Even chance 0..1 for a seed and a number.
pub fn chance(a: u64, b: u64) -> f64 { (hash(a, b) >> 11) as f64 / (1u64 << 53) as f64 }
/// Smooth wandering, -1..1, about one turn for each unit of x.
pub fn wander(x: f64, seed: u64) -> f64 { let i = x.floor(); let f = x - i; let g = |k: f64| 2.0 * chance(seed, k as i64 as u64) - 1.0; let (a, b) = (g(i), g(i + 1.0)); let e = ease(f); (a * f * (1.0 - e) + b * (f - 1.0) * e) * 2.2 }
/// Damped spring moved over dt without error for a goal that stands still in that time: x, its speed, goal, rate w (rad/s), damping z below one.
pub fn spring(x: &mut f64, v: &mut f64, goal: f64, w: f64, z: f64, dt: f64) { let z = z.min(0.999); let d = *x - goal; let a = z * w; let wd = w * (1.0 - z * z).sqrt(); let e = (-a * dt).dexp(); let (s, c) = (wd * dt).dsin_cos(); let k = (*v + a * d) / wd; *x = goal + e * (d * c + k * s); *v = e * (*v * c - (a * k + wd * d) * s); }
pub fn springv(x: &mut V, v: &mut V, goal: V, w: f64, z: f64, dt: f64) { spring(&mut x.0, &mut v.0, goal.0, w, z, dt); spring(&mut x.1, &mut v.1, goal.1, w, z, dt); spring(&mut x.2, &mut v.2, goal.2, w, z, dt); }
/// Same steps a second for everything that keeps a state. Pictures fall between steps and are read by a cubic, so the frame rate changes nothing.
pub const HZ: f64 = 120.0;
pub const DT: f64 = 1.0 / HZ;
