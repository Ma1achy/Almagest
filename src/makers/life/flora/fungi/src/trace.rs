use crate::{geometry::*, mesh::B5};
pub struct Cam {
    pub eye: V,
    pub to: V,
    pub lens_mm: f32,
    pub stop: f32,
    pub sharp: V,
    pub roll: f32,
}

pub struct Cloud {
    pub lo: V,
    pub hi: V,
    pub f: Box<dyn Fn(V) -> f32 + Sync>,
    pub g: f32,
    pub tint: B5,
}
