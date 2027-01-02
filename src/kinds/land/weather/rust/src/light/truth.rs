#[path = "../../../../../../core/physics/light/fresnel.gen.rs"]
mod fresnel;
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
    fresnel::fresnel(c, 1.334)
}

#[path = "truth/trace.rs"]
pub mod trace;
