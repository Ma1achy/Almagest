//! Eyeballs, claws and other hard parts set into a body.
use crate::{geo::*, m::*, trace::EyeLook};
pub fn eyeball(e: &EyeLook) -> Mesh { let mut m = Mesh::new(Kind::Eye); let (nu, nv) = (48u32, 64u32); let (a, b) = basis(e.look); for i in 0..nu { let t = 3.14159265 * (i as f32 + 0.001) / (nu as f32 - 0.99); for j in 0..nv { let q = 6.2831853 * j as f32 / nv as f32; let d = e.look * t.cos() + (a * q.cos() + b * q.sin()) * t.sin(); m.put(e.c + d * e.r, d, Stuff::default(), [t, q]); } } m.weave(0, nu, nv, true); m }
