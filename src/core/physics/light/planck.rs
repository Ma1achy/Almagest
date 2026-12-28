#[path = "planck.gen.rs"]
mod planck;
pub use self::planck::{perMetreAtUm as per_m, planckCgs as cgs, planckUm as per_um};

pub fn weight(um: f32, t: f32) -> f32 {
    planck::planckWeight(um as f64, t as f64) as f32
}
