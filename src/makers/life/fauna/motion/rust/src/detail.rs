use crate::math::*;
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Share {
    pub full: f64,
    pub plain: f64,
    pub few: f64,
}

pub fn share(px: f64, miss: (f64, f64), e: f64, own: f64) -> Share {
    let k = mix(0.88, 1.14, own);
    let a = e / miss.0 * k;
    let b = e / miss.1 * k;
    let full = smooth(0.8 * a, 1.25 * a, px);
    let few = 1.0 - smooth(0.8 * b, 1.25 * b, px);
    let few = few * (1.0 - full);
    Share { full, plain: 1.0 - full - few, few }
}

pub fn steps(px_per_m: f64, acc: f64) -> f64 {
    (px_per_m * acc / 27.0).sqrt().clamp(4.0, HZ)
}
