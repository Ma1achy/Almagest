use crate::coat::Strand;
use ::body::{vector::*, mesh::Mesh};
#[derive(Clone, Copy)]
pub struct Mat {
    pub kind: f32,
    pub refl: V,
    pub tran: V,
    pub rough: f32,
    pub f0: f32,
    pub vein: f32,
    pub nv: f32,
    pub tex: f32,
    pub bump: f32,
    pub moss: f32,
    pub spot: f32,
    pub lichen: f32,
}
impl Mat {
    pub fn new(kind: u32) -> Mat {
        Mat {
            kind: kind as f32,
            refl: V::all(1.0),
            tran: V::default(),
            rough: 0.6,
            f0: 0.035,
            vein: 0.0,
            nv: 1.0,
            tex: 0.0,
            bump: 0.0,
            moss: 0.0,
            spot: 0.0,
            lichen: 0.0,
        }
    }
    pub fn list(&self) -> [f32; 16] {
        [
            self.kind,
            self.refl.0,
            self.refl.1,
            self.refl.2,
            self.tran.0,
            self.tran.1,
            self.tran.2,
            self.rough,
            self.f0,
            self.vein,
            self.nv,
            self.tex,
            self.bump,
            self.moss,
            self.spot,
            self.lichen,
        ]
    }
}
pub struct Sheet {
    pub m: Mesh,
    pub uv: Vec<[f32; 2]>,
    pub col: Vec<[u8; 4]>,
    pub mat: Vec<u32>,
}
#[derive(Default)]
pub struct Animal {
    pub feet: Vec<V>,
    pub mats: Vec<Mat>,
    pub sheets: Vec<Sheet>,
    pub hair: Vec<(u32, Vec<Strand>)>,
}
