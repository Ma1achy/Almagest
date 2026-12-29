// Shared part: how things meet the ground. Soil creeps and washes against a stone and stays in its shelter; the ground rises to meet it, finer and paler,
// so that no piece stands on a clean line.
use crate::{stone_noise::*, v32::*};
#[derive(Clone, Copy)] pub struct Lie { pub x: f32, pub y: f32, /** half the width, m */ pub r: f32, /** how far it stands out of the ground, m */ pub tall: f32, pub h: u32 }
pub struct Bank { g: f32, cell: std::collections::HashMap<(i32, i32), Vec<Lie>>, /** way downhill or downwind, a unit vector: soil gathers on the other side */ pub lee: (f32, f32) }
impl Bank {
    pub fn new(list: &[Lie], lee: (f32, f32)) -> Bank { let g = 1.0; let mut cell: std::collections::HashMap<(i32, i32), Vec<Lie>> = Default::default(); for l in list { let e = l.r * 2.4; for j in ((l.y - e) / g).floor() as i32..=((l.y + e) / g).floor() as i32 { for i in ((l.x - e) / g).floor() as i32..=((l.x + e) / g).floor() as i32 { cell.entry((i, j)).or_default().push(*l); } } } Bank { g, cell, lee } }
    /// Rise of the ground at a point, m, and share of fresh fines there, 0..1.
    pub fn at(&self, x: f32, y: f32) -> (f32, f32) { let Some(c) = self.cell.get(&((x / self.g).floor() as i32, (y / self.g).floor() as i32)) else { return (0.0, 0.0) }; let (mut up, mut fine) = (0.0f32, 0.0f32);
        for l in c { let (dx, dy) = (x - l.x, y - l.y); let d = (dx * dx + dy * dy).sqrt() / l.r; if d > 2.4 { continue; } let side = (dx * self.lee.0 + dy * self.lee.1) / (d * l.r).max(1e-4); let q = 0.6 + 0.4 * gn(V(dx / l.r * 1.7, dy / l.r * 1.7, bit(l.h, 40) * 50.0), 611); let a = l.tall * (0.20 - 0.13 * side) * q; let f = (-((d - 0.75).max(0.0) / 0.42).powi(2)).exp(); up = up.max(a * f); fine = fine.max(f * (0.7 - 0.4 * side) * q); } (up, sat(fine)) }
}
