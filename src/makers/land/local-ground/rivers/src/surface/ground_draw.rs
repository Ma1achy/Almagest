use crate::vector::*;
pub struct Water {
    pub z: f32,
    pub loss: V,
    pub wave: f32,
    pub flow: f32,
}
#[derive(Clone, Copy)]
pub struct Cam {
    pub eye: V,
    pub look: V,
    pub fov: f32,
    pub lens: f32,
    pub focus: f32,
    pub w: usize,
    pub h: usize,
}
impl Cam {
    pub fn px(&self) -> f32 {
        2.0 * (self.fov.to_radians() * 0.5).tan() / self.w as f32
    }
}
