//! `v32` with value noise beside it.
pub use crate::v32::*;
fn h3(x: i32, y: i32, z: i32) -> f32 { let mut h = (x as u32).wrapping_mul(0x8da6b343) ^ (y as u32).wrapping_mul(0xd8163841) ^ (z as u32).wrapping_mul(0xcb1ab31f); h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d); h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39); ((h ^ (h >> 15)) & 0xffffff) as f32 / 8388608.0 - 1.0 }
/// Value noise, -1..1, quintic.
pub fn noise(p: V) -> f32 {
    let (i, j, k) = (p.0.floor(), p.1.floor(), p.2.floor()); let q = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0); let (u, v, w) = (q(p.0 - i), q(p.1 - j), q(p.2 - k)); let (i, j, k) = (i as i32, j as i32, k as i32); let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    let f = |k: i32| l(l(h3(i, j, k), h3(i + 1, j, k), u), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v); l(f(k), f(k + 1), w)
}
pub fn fbm(mut p: V, n: i32) -> f32 { let (mut a, mut s) = (0.5, 0.0); for _ in 0..n { s += a * noise(p); a *= 0.5; p = V(p.0 * 1.6 + p.1 * 1.2 + 3.7, p.1 * 1.6 - p.0 * 1.2 + 1.3, p.2 * 2.0 + 5.1); } s }
