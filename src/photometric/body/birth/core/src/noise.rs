//! Noise and maps of photoreal/tools/objects/planet-discs-2/volume.py, line by line.
use std::f64::consts::PI;
pub const TAU: f64 = 2.0 * PI;
pub const LATK: f64 = 0.42;

#[inline(always)]
pub fn hsh(i: i64, j: i64, k: i64, s: i64) -> u32 {
    let f = |a: i64| (a as u32).wrapping_mul(1664525).wrapping_add(1013904223);
    let (mut x, mut y, mut z) = (f(i), f(j), f(k.wrapping_add(s.wrapping_mul(7919))));
    x = x.wrapping_add(y.wrapping_mul(z)); y = y.wrapping_add(z.wrapping_mul(x)); z = z.wrapping_add(x.wrapping_mul(y));
    x ^= x >> 16; y ^= y >> 16; z ^= z >> 16;
    x.wrapping_add(y.wrapping_mul(z))
}
#[inline(always)]
fn grad(h: u32, a: f64, b: f64, c: f64) -> f64 {
    let h = h & 15; let u = if h < 8 { a } else { b }; let v = if h < 4 { b } else if h == 12 || h == 14 { a } else { c };
    (if h & 1 == 0 { u } else { -u }) + (if h & 2 == 0 { v } else { -v })
}
/// Gradient noise, periodic in v over `wrap` cells (0: not periodic). Mean 0, about +-0.7.
pub fn gnoise(u: f64, v: f64, w: f64, wrap: i64, s: i64) -> f64 {
    let (fi, fj, fk) = (u.floor(), v.floor(), w.floor()); let (a, b, c) = (u - fi, v - fj, w - fk); let (i, mut j, k) = (fi as i64, fj as i64, fk as i64);
    let q5 = |a: f64| a * a * a * (a * (a * 6.0 - 15.0) + 10.0); let (fa, fb, fc) = (q5(a), q5(b), q5(c));
    let mut j1 = j + 1;
    if wrap > 0 { j = j.rem_euclid(wrap); j1 = j1.rem_euclid(wrap); }
    let mut o = 0.0;
    for q in 0..2i64 {
        let cc = c - q as f64; let wc = if q == 1 { fc } else { 1.0 - fc }; let kk = k + q;
        o += wc * ((1.0 - fa) * ((1.0 - fb) * grad(hsh(i, j, kk, s), a, b, cc) + fb * grad(hsh(i, j1, kk, s), a, b - 1.0, cc))
            + fa * ((1.0 - fb) * grad(hsh(i + 1, j, kk, s), a - 1.0, b, cc) + fb * grad(hsh(i + 1, j1, kk, s), a - 1.0, b - 1.0, cc)));
    }
    o
}
pub fn fbm(x: f64, y: f64, z: f64, o0: i64, o1: i64, s: i64) -> f64 {
    let (mut a, mut amp, mut f) = (0.0, 1.0, 1.0);
    for o in 0..o1 {
        let q = o as f64;
        if o >= o0 { a += amp * gnoise(x * f + 5.2 * q, y * f + 1.3 * q, z * f + 7.7 * q, 0, s + o); }
        amp *= 0.58; f *= 2.03;
    }
    a
}
/// Latitude of row j: finer near the disc.
pub fn lat_of(j: usize, nt: usize) -> f64 { let u = 2.0 * (j as f64 + 0.5) / nt as f64 - 1.0; PI / 2.0 * (LATK * u + (1.0 - LATK) * u * u * u) }

/// A map over rows and round columns.
pub struct Map { pub n: usize, pub m: usize, pub v: Vec<f32> }
/// Bilinear read of a flow map [ln r, phi]; rows span ln 0.2 .. ln 5.
pub fn map_at(q: &Map, lr: f64, phi: f64) -> f64 {
    let (n, m) = (q.n, q.m); let mut a = (lr + 1.6094379) / 3.2188758 * n as f64 - 0.5; let mut f = (phi / TAU).rem_euclid(1.0) * m as f64 - 0.5;
    if a <= 0.0 || a >= n as f64 - 1.0 { return 1.0; }
    let i = a as usize; let j = f.floor(); a -= i as f64; f -= j; let j0 = (j as i64).rem_euclid(m as i64) as usize; let j1 = (j as i64 + 1).rem_euclid(m as i64) as usize;
    let g = |i: usize, j: usize| q.v[i * m + j] as f64;
    (1.0 - a) * ((1.0 - f) * g(i, j0) + f * g(i, j1)) + a * ((1.0 - f) * g(i + 1, j0) + f * g(i + 1, j1))
}
