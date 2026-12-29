//! What a maker hands over: a shape with colours at its corners. The first lines of cloud/photo-real's scene.rs; what drew them is not here.
use crate::m::*;
#[derive(Clone, Copy, PartialEq, Debug)] pub enum Kind { /** solid */ Ground, /** thin: passes light of its own colour, by the share in the fourth byte */ Leaf }
pub struct Raw { pub pos: Vec<V>, pub nrm: Vec<V>, pub col: Vec<[u8; 4]>, pub idx: Vec<[u32; 3]>, pub kind: Kind }
pub const ONE: M = M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
#[inline] pub fn code(c: V, w: f32) -> [u8; 4] { let q = |x: f32| (sat(x).sqrt() * 255.0 + 0.5) as u8; [q(c.0), q(c.1), q(c.2), (sat(w) * 255.0 + 0.5) as u8] }
pub fn normals(pos: &[V], idx: &[[u32; 3]]) -> Vec<V> { let mut n = vec![V::default(); pos.len()]; for t in idx { let (a, b, c) = (pos[t[0] as usize], pos[t[1] as usize], pos[t[2] as usize]); let g = (b - a).cross(c - a); for &k in t { n[k as usize] += g; } } n.into_iter().map(|v| v.unit()).collect() }
impl Raw { pub fn new(kind: Kind) -> Raw { Raw { pos: vec![], nrm: vec![], col: vec![], idx: vec![], kind } } }
