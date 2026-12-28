use crate::m::V;
#[derive(Clone, Copy, Debug)] pub struct G { pub z: f32,   pub dx: f32, pub dy: f32, pub c: V, pub a: f32, pub way: u8, /** 0..1, by way: share of flakes, wetness */ pub q: f32, /** how far light spreads inside, m */ pub deep: f32 }
impl Default for G { fn default() -> G { G { z: 0.0, dx: 0.0, dy: 0.0, c: V::all(0.2), a: 0.95, way: 0, q: 0.0, deep: 0.0 } } }
pub enum Web {   Rings { foot: (f32, f32), high: f32, az: f32, half: f32, px: f32, near: f32, far: f32 },   Patch { at: (f32, f32), half: f32, n: usize, far: f32 } }
