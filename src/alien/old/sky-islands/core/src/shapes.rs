//! Outlines first: every piece as a black shape, before any light or colour. Also a grey clay view.
use crate::{m::*, rock::*, scene::Raw, skin::*};
pub fn raw(s: Skin, mat: u32) -> Raw { let n = s.pos.len(); let t = s.idx.len(); Raw { pos: s.pos, nrm: s.nrm, uv: vec![[0.0; 2]; n], col: vec![[128, 128, 128, 128]; n], idx: s.idx, mat: vec![mat; t] } }
pub fn mesh(i: &Isle, cell: &(dyn Fn(V, f32) -> f32 + Sync)) -> Skin { let band = 0.55 * i.big + 2.0; joined(skin(i.lo(), i.hi(), band, &|p| i.mass(p), &|p, c| i.solid(p, c), cell), 0.03) }
