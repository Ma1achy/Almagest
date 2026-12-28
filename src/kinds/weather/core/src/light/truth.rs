use crate::base::*;
pub fn glint(v: V, i: V, n: V, m2: f32) -> f32 {
    let h = unit([v[0] + i[0], v[1] + i[1], v[2] + i[2]]);
    let (c, x, mv) = (dot(h, n), dot(h, v).max(1e-4), dot(n, v).max(1e-3));
    if c <= 0.05 || dot(n, i) <= 0.0 {
        return 0.0;
    }
    let t2 = (1.0 - c * c) / (c * c);
    let ps = (-t2 / m2).exp() / (PI * m2);
    fresnel(x) * (x / (mv * c)).min(1.3) * ps / (c * c * c * 4.0 * x)
}
#[inline]
pub fn fresnel(c: f32) -> f32 {
    let c = c.clamp(0.0, 1.0);
    let s2 = (1.0 - c * c) / (1.334 * 1.334);
    let t = (1.0 - s2).sqrt();
    let a = (c - 1.334 * t) / (c + 1.334 * t);
    let b = (1.334 * c - t) / (1.334 * c + t);
    0.5 * (a * a + b * b)
}
