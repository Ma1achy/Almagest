//! What `mass.rs` (taken unchanged from the job crags) asks of a body of rock, answered here by a closed form of the body's outline
//! in place of a worn-down mountain map: how deep a place lies inside, and how the beds run.
use super::{m::*, noise::*};
#[derive(Clone, Copy, Debug)] pub struct Unit { pub z: f32, pub kind: u8 }
#[derive(Clone, Copy, Debug)] pub struct Lie { pub to: V, pub dip: f32, pub seed: u32 }
impl Lie { pub fn up(&self, p: V) -> f32 { p.2 + self.dip * p.dot(self.to) + 1.6 * gn(V(p.0 / 90.0, p.1 / 90.0, 0.5), self.seed + 1) } }
pub type Body = Box<dyn Fn(V) -> f32 + Sync + Send>;
/// Outline of the rock: metres inside, below 0 in the open. It may not change faster than about 1.4 m a metre.
pub struct Relief { pub body: Body, pub lo: f32, pub hi: f32, /** box that holds it */ pub a: V, pub b: V, pub lie: Lie, pub unit: Vec<Unit> }
pub fn find(unit: &[Unit], z: f32) -> &Unit { let i = unit.partition_point(|u| u.z <= z); &unit[i.max(1) - 1] }
impl Relief {
    #[inline] pub fn depth(&self, p: V) -> f32 { (self.body)(p) }
    #[inline] pub fn clear(&self, p: V) -> f32 { self.depth(p).abs() * 0.7 }
    pub fn away(&self, p: V) -> f32 { let f = |x: f32, a: f32, b: f32| (a - x).max(x - b).max(0.0); let (x, y, z) = (f(p.0, self.a.0, self.b.0), f(p.1, self.a.1, self.b.1), f(p.2, self.a.2, self.b.2)); (x * x + y * y + z * z).sqrt() }
}
