//! Gradient noise of early-universe noise.py, which cmb foreground.py repeats: 0.0 to 1 octaves may be parts, for clean detail.
#[inline(always)]
fn h(i: i64, j: i64, k: i64, s: i64) -> i64 {
    let m = 0xFFFFFFFFi64;
    let mut h = (i.wrapping_mul(374761393) + j.wrapping_mul(668265263) + k.wrapping_mul(2147483647) + s.wrapping_mul(1274126177)) & m;
    h = ((h ^ (h >> 13)).wrapping_mul(1274126177)) & m;
    h = ((h ^ (h >> 16)).wrapping_mul(2246822519)) & m;
    h ^ (h >> 13)
}
#[inline(always)]
fn g(h: i64, x: f64, y: f64, z: f64) -> f64 {
    let h = h & 15;
    let u = if h < 8 { x } else { y };
    let v = if h < 4 { y } else if h == 12 || h == 14 { x } else { z };
    (if h & 1 == 0 { u } else { -u }) + (if h & 2 == 0 { v } else { -v })
}
pub fn perlin(x: f64, y: f64, z: f64, s: i64) -> f64 {
    let (a, b, c) = (x.floor(), y.floor(), z.floor());
    let (i, j, k, x, y, z) = (a as i64, b as i64, c as i64, x - a, y - b, z - c);
    let e = |t: f64| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (u, v, w) = (e(x), e(y), e(z));
    let mut t = 0.0;
    for c in 0..8i64 {
        let (a, b, e) = (c & 1, c >> 1 & 1, c >> 2);
        t += (if a == 1 { u } else { 1.0 - u }) * (if b == 1 { v } else { 1.0 - v }) * (if e == 1 { w } else { 1.0 - w }) * g(h(i + a, j + b, k + e, s), x - a as f64, y - b as f64, z - e as f64);
    }
    t
}
#[inline(always)]
fn turn(x: f64, y: f64, z: f64) -> (f64, f64, f64) { ((1.6 * y + 1.2 * z) + 7.1, (-1.6 * x + 0.72 * y - 0.96 * z) + 3.7, (-1.2 * x - 0.96 * y + 1.28 * z) + 1.3) }
/// Fractal noise with a spread of one.
pub fn fbm(mut x: f64, mut y: f64, mut z: f64, s: i64, octaves: f64, gain: f64) -> f64 {
    let (mut a, mut t, mut v) = (1.0, 0.0, 0.0);
    for o in 0..octaves.ceil() as i64 {
        t += a * (octaves - o as f64).min(1.0) * perlin(x, y, z, s + o);
        v += a * a * 0.075;
        (x, y, z) = turn(x, y, z);
        a *= gain;
    }
    t / v.sqrt()
}
/// Threads and sheets, 0 to 1.
pub fn ridge(mut x: f64, mut y: f64, mut z: f64, s: i64, octaves: f64, gain: f64) -> f64 {
    let (mut a, mut t, mut v, mut c) = (1.0, 0.0, 0.0, 1.0f64);
    for o in 0..octaves.ceil() as i64 {
        let p = 1.0 - (perlin(x, y, z, s + o).abs() * 2.2).min(1.0);
        let p = p * p * c;
        t += a * (octaves - o as f64).min(1.0) * p;
        v += a;
        c = (p * 1.8).min(1.0);
        (x, y, z) = turn(x, y, z);
        a *= gain;
    }
    t / v
}
