//! Where the eye stands and how its picture is laid out.
use crate::core::*;
#[derive(Clone, Debug)]
pub struct Cam { pub z: f32, pub f: V3, pub r: V3, pub u: V3, pub tan: f32, pub w: usize, pub h: usize, /** samples a pixel side */ pub ss: usize }
impl Cam {
    pub fn new(z: f32, az: f32, pitch: f32, fov: f32, w: usize, h: usize, ss: usize) -> Cam { let (a, p) = (az.to_radians(), pitch.to_radians()); let f = [p.cos() * a.cos(), p.cos() * a.sin(), p.sin()]; let r = [a.sin(), -a.cos(), 0.0]; Cam { z, f, r, u: cross(r, f), tan: (fov.to_radians() / 2.0).tan() * h as f32 / w as f32, w, h, ss } }
    /// Angle of a pixel, rad.
    pub fn px(&self) -> f32 { 2.0 * self.tan / self.h as f32 }
    /// Direction through a point of the picture, pixels; not unit.
    pub fn ray(&self, x: f32, y: f32) -> V3 { let k = self.px(); add(add(self.f, self.r, (x - self.w as f32 / 2.0) * k), self.u, (self.h as f32 / 2.0 - y) * k) }
}
/// Saves linear light: width, height, the light on a level white card (rgb), degrees a pixel, then rgb floats.
pub fn save(p: &str, w: usize, h: usize, card: V3, px: f32, d: &[V3]) { let mut b: Vec<u8> = vec![]; for x in [w as u32, h as u32] { b.extend(x.to_le_bytes()); } for x in card.iter().chain([&px]) { b.extend(x.to_le_bytes()); } for c in d { for x in c { b.extend(x.to_le_bytes()); } } std::fs::write(p, b).unwrap() }
