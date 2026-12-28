use crate::{vector::V, mass::Ask};
pub trait Solid: Sync { fn at(&self, p: V, fp: f32) -> Ask;   fn at_near(&self, p: V, fp: f32, _near: bool) -> Ask { self.at(p, fp) } }
