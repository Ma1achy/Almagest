//! Heat to light by Planck's law, and what every skin gives back. Three wavelengths a view; a band changes the wavelengths and nothing else.
use crate::m::*;
/// 620, 550, 465 nm, and a window of the hot air at 2.3 um three times over.
pub const EYE: [f32; 3] = [0.620, 0.550, 0.465]; pub const HEAT: [f32; 3] = [2.30, 2.30, 2.30];
/// W/m2/sr/um
pub fn planck(um: f32, t: f32) -> f32 { let x = 14387.8 / (um as f64 * t.max(1.0) as f64); (1.19104e8 / (um as f64).powi(5) / (x.exp() - 1.0).max(1e-300)) as f32 }
/// Light of a black body in the eye's three bands, in units where a 6500 K body of the same green light is even. Scaled so that melt at 1400 K has a red near 1.
pub fn glow(t: f32) -> V { if t < 620.0 { return V::default(); } let r = |i: usize| planck(EYE[i], t) / planck(EYE[i], 6500.0) * planck(EYE[1], 6500.0); let k = 1.0 / 400.0; V(r(0) * k, r(1) * k, r(2) * k) }
/// Six stones, grey values from measured reflectance of fresh and weathered faces (PRIOR): basalt, iron-rich, glass, silica-rich, olivine-rich.
pub const STONES: [(V, f32); 5] = [(V(0.082, 0.079, 0.075), 0.55), (V(0.125, 0.088, 0.066), 0.62), (V(0.030, 0.031, 0.034), 0.20), (V(0.25, 0.228, 0.20), 0.60), (V(0.115, 0.118, 0.080), 0.50)];
pub const DUST: V = V(0.155, 0.135, 0.115); pub const VEIN: V = V(0.55, 0.51, 0.45);
#[derive(Clone, Copy)] pub struct Surf { pub col: V, pub rough: f32, pub f0: f32, /** K */ pub t: f32, /** bump: change of the normal */ pub bump: V, /** 0 rock 1 glass 2 dust 3 crystal 4 silicone 5 melt */ pub stuff: usize, /** share of light that enters and scatters back softly */ pub soft: f32 }
impl Default for Surf { fn default() -> Surf { Surf { col: V::all(0.08), rough: 0.6, f0: 0.045, t: 483.0, bump: V::default(), stuff: 0, soft: 0.0 } } }
pub fn grad(p: V, f: f32) -> V { let e = 0.25; let q = p * f; let n = noise(q); V(noise(q + V(e, 0.0, 0.0)) - n, noise(q + V(0.0, e, 0.0)) - n, noise(q + V(0.0, 0.0, e)) - n) * (1.0 / e) }
