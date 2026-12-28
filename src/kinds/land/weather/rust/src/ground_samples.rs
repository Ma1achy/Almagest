use super::say;
use crate::{
    kinds::*,
    m::{exp, ln, mix, sin, smooth},
    noise::{hash, noise},
    state::*,
};
fn h01(n: i64, a: i32, b: i32, seed: u32) -> f32 {
    let h = hash(n as i32, (n >> 32) as i32 ^ (a << 8), b, seed);
    (h & 0xffffff) as f32 / 16777216.0
}

#[path = "gusts.rs"]
mod gusts;
use gusts::*;
#[path = "lightning.rs"]
mod lightning;
use lightning::*;
#[path = "snow.rs"]
mod snow;
use snow::*;

pub fn bow(n: f32, k: u32) -> f32 {
    let p = k as f64 + 1.0;
    let n = n as f64;
    let ci = ((n * n - 1.0) / (p * p - 1.0)).sqrt();
    let i = std::f64::consts::FRAC_PI_2 - asin_(ci);
    let r = asin_(sin(i) / n);
    let d = (2.0 * (i - r) + k as f64 * (std::f64::consts::PI - 2.0 * r)) * 57.29578;
    if k == 1 {
        (180.0 - d) as f32
    } else {
        (d - 180.0).abs() as f32
    }
}
fn asin_(x: f64) -> f64 {
    let x = x.clamp(-1.0, 1.0);
    let mut y = x;
    for _ in 0..40 {
        let c = crate::m::cos(y);
        if c.abs() < 1e-9 {
            break;
        }
        let d = (sin(y) - x) / c;
        y = (y - d).clamp(-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2);
        if d.abs() < 1e-13 {
            break;
        }
    }
    y
}

#[path = "ground_tests.rs"]
mod ground_tests;
