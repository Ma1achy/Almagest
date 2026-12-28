//! source: planet-geology rows 0..22; rest ESTIMATE from memory
use crate::{math::*, optics::*};
pub const MORE: [[f32; 8]; 14] = [
      [0.050, 0.053, 0.056, 0.060, 0.066, 0.074, 0.078, 0.05],   [0.055, 0.075, 0.145, 0.19, 0.24, 0.27, 0.26, 0.06],   [0.078, 0.128, 0.128, 0.38, 0.42, 0.27, 0.17, 0.03],   [0.27, 0.315, 0.31, 0.44, 0.48, 0.42, 0.33, 0.04],
      [0.105, 0.160, 0.215, 0.28, 0.32, 0.32, 0.27, 0.05],   [0.60, 0.64, 0.66, 0.68, 0.66, 0.55, 0.42, 0.05],   [0.060, 0.066, 0.073, 0.085, 0.10, 0.115, 0.12, 0.05],   [0.23, 0.26, 0.285, 0.32, 0.35, 0.36, 0.34, 0.06],
      [0.17, 0.245, 0.315, 0.38, 0.44, 0.47, 0.44, 0.06],   [0.060, 0.078, 0.095, 0.13, 0.15, 0.10, 0.06, 0.03],   [0.155, 0.170, 0.182, 0.20, 0.22, 0.23, 0.23, 0.07],   [0.78, 0.76, 0.66, 0.50, 0.22, 0.06, 0.05, 0.03],   [0.106, 0.120, 0.131, 0.165, 0.205, 0.22, 0.21, 0.06],   [0.13, 0.27, 0.45, 0.56, 0.60, 0.60, 0.58, 0.06]];
pub mod sub { pub const GLASSY: usize = 23; pub const SCORIA: usize = 24; pub const MOSS: usize = 25; pub const LICHEN: usize = 26; pub const YELLOW: usize = 27; pub const SINTER: usize = 28; pub const ASH: usize = 29; pub const PUMICE: usize = 30; pub const DUST: usize = 31; pub const DAMP: usize = 32; pub const ANDESITE: usize = 33; pub const ICE: usize = 34; pub const RIND: usize = 35; pub const DYE: usize = 36; }
pub struct Subst { pub r: Vec<[f32; 3]>, pub rust: [f32; 3] }
impl Subst { pub fn new(n: &Nodes) -> Subst { let f = |t: &[f32; 8], w: f32| { if w <= WAVES[0] { return t[0] } for k in 0..7 { if w <= WAVES[k + 1] { return mix(t[k], t[k + 1], (w - WAVES[k]) / (WAVES[k + 1] - WAVES[k])) } } t[7] }; Subst { r: TABLE.iter().chain(MORE.iter()).map(|t| n.wave.map(|w| f(t, w))).collect(), rust: n.rust } } }
#[derive(Clone, Copy)] pub struct Mix { pub c: [f32; 3], pub left: f32 }
impl Mix { pub fn new() -> Mix { Mix { c: [0.0; 3], left: 1.0 } } #[inline] pub fn put(&mut self, s: &Subst, k: usize, a: f32) { let v = a.clamp(0.0, 1.0) * self.left; for q in 0..3 { self.c[q] += v * s.r[k][q] } self.left -= v } }
