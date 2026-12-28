use crate::almagest_math::{exp, ln};
#[inline(always)]
pub fn above(t: f32, s: f32) -> f32 {
    let k = s * 0.56;
    let x = t / k;
    if x > 30.0 {
        t
    } else {
        k * ln(1.0 + exp(x))
    }
}
#[inline(always)]
pub fn share_below(t: f32, s: f32) -> f32 {
    1.0 / (1.0 + exp((t / (s * 0.56)).clamp(-30.0, 30.0)))
}
