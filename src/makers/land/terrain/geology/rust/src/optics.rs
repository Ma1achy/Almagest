//! source: ESTIMATE, reflectance spectra from memory
#[path = "../../../../../../core/physics/light/planck.rs"]
mod planck;
use crate::math::*;
pub const WAVES: [f32; 8] = [0.45, 0.55, 0.65, 0.86, 1.25, 1.65, 2.2, 10.6];

pub const TABLE: [[f32; 8]; 23] = [
    [0.15, 0.17, 0.19, 0.22, 0.25, 0.26, 0.24, 0.05],
    [0.19, 0.235, 0.28, 0.33, 0.38, 0.39, 0.36, 0.06],
    [0.23, 0.29, 0.345, 0.41, 0.47, 0.50, 0.46, 0.10],
    [0.34, 0.385, 0.42, 0.46, 0.51, 0.52, 0.46, 0.05],
    [0.19, 0.225, 0.26, 0.31, 0.34, 0.35, 0.33, 0.07],
    [0.062, 0.067, 0.072, 0.08, 0.09, 0.10, 0.10, 0.06],
    [0.17, 0.195, 0.22, 0.26, 0.30, 0.31, 0.30, 0.06],
    [0.25, 0.28, 0.30, 0.34, 0.38, 0.39, 0.37, 0.09],
    [0.17, 0.19, 0.205, 0.24, 0.28, 0.29, 0.28, 0.08],
    [0.56, 0.59, 0.61, 0.64, 0.66, 0.60, 0.50, 0.05],
    [0.70, 0.71, 0.68, 0.55, 0.30, 0.08, 0.06, 0.03],
    [0.36, 0.40, 0.42, 0.40, 0.28, 0.12, 0.10, 0.04],
    [0.085, 0.10, 0.115, 0.14, 0.18, 0.21, 0.22, 0.05],
    [0.105, 0.15, 0.20, 0.28, 0.35, 0.38, 0.34, 0.05],
    [0.93, 0.93, 0.91, 0.84, 0.55, 0.08, 0.07, 0.01],
    [0.030, 0.062, 0.043, 0.40, 0.40, 0.24, 0.12, 0.02],
    [0.11, 0.165, 0.22, 0.36, 0.45, 0.42, 0.32, 0.03],
    [0.018, 0.034, 0.024, 0.32, 0.30, 0.15, 0.06, 0.015],
    [0.33, 0.56, 0.64, 0.68, 0.70, 0.70, 0.68, 0.06],
    [0.70, 0.76, 0.78, 0.80, 0.78, 0.70, 0.60, 0.10],
    [0.15, 0.22, 0.30, 0.36, 0.34, 0.18, 0.13, 0.04],
    [0.035, 0.036, 0.037, 0.04, 0.045, 0.05, 0.05, 0.10],
    [0.06, 0.07, 0.085, 0.11, 0.15, 0.17, 0.17, 0.06],
];
pub mod id {
    pub const SNOW: usize = 14;
    pub const GRASS: usize = 15;
    pub const STRAW: usize = 16;
    pub const WOOD: usize = 17;
    pub const SULPHUR: usize = 18;
    pub const FROST: usize = 19;
    pub const STAIN: usize = 20;
    pub const GLASS: usize = 21;
    pub const VARNISH: usize = 22;
}
/// source: ESTIMATE, haematite edge ~0.55 um, band 0.86 um
const RUST: [f32; 8] = [0.45, 0.66, 0.96, 1.02, 1.12, 1.1, 1.05, 1.0];
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Band {
    Eye,
    Near,
    Heat,
}
#[derive(Clone)]
pub struct Nodes {
    pub wave: [f32; 3],
    pub r: Vec<[f32; 3]>,
    pub rust: [f32; 3],
    pub band: Band,
    pub star: [f32; 3],
}
fn read(t: &[f32; 8], w: f32) -> f32 {
    if w <= WAVES[0] {
        return t[0];
    }
    for k in 0..7 {
        if w <= WAVES[k + 1] {
            return mix(t[k], t[k + 1], (w - WAVES[k]) / (WAVES[k + 1] - WAVES[k]));
        }
    }
    t[7]
}
impl Nodes {
    pub fn new(b: Band) -> Nodes {
        let wave = match b {
            Band::Eye => [0.65, 0.55, 0.45],
            Band::Near => [2.2, 1.65, 0.86],
            Band::Heat => [10.6; 3],
        };
        Nodes {
            wave,
            r: TABLE.iter().map(|t| wave.map(|w| read(t, w))).collect(),
            rust: wave.map(|w| read(&RUST, w)),
            band: b,
            star: match b {
                Band::Heat => [0.0006; 3],
                _ => [1.0; 3],
            },
        }
    }
}

pub fn planck(um: f32, t: f32) -> f32 {
    planck::per_um(um as f64, t as f64) as f32
}
/// source: ESTIMATE, Sun 5772 K, 6.8e-5 sr
pub fn glow(n: &Nodes, t: f32) -> [f32; 3] {
    n.wave.map(|w| planck(w, t) / (planck(w, 5772.0) * 6.8e-5 / std::f32::consts::PI))
}
