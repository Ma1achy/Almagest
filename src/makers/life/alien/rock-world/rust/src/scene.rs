use crate::vector::*;
use crate::net::*;
use crate::stone::*;
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mat {
    Land,
    Stone(usize),
    Muscle,
    Crystal(u8),
    Reef(u8),
    Melt,
}
pub struct Shape {
    pub m: Mesh,
}
#[derive(Clone)]
pub struct Item {
    pub shape: usize,
    pub m: M,
    pub inv: M,
    pub mat: Mat,
    pub size: f32,
    pub warm: f32,
    pub luck: f32,
    pub vel: V,
    pub dust: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Lamp {
    pub p: V,
    pub n: V,
    pub area: f32,
    pub half: f32,
    pub l: V,
    pub hot: f32,
}
#[derive(Default)]
pub struct Scene {
    pub shapes: Vec<Shape>,
    pub items: Vec<Item>,
    pub blocks: Vec<Block>,
    pub lamps: Vec<Lamp>,
}
impl Item {
    pub fn new(shape: usize, m: M, mat: Mat) -> Item {
        Item { shape, m, inv: m.inv(), mat, size: 1.0, warm: 0.0, luck: 0.5, vel: V::default(), dust: 0.3 }
    }
}
impl Scene {
    pub fn add(&mut self, m: Mesh) -> usize {
        self.shapes.push(Shape { m });
        self.shapes.len() - 1
    }
}
pub fn place(p: V, yaw: f32, tilt: V, s: f32) -> M {
    let r = turn_about(V(0.0, 0.0, 1.0), V::default(), yaw);
    let l = tilt.len();
    let q = if l > 1e-5 { mul(&turn_about(tilt * (1.0 / l), V::default(), l), &r) } else { r };
    let m = q.0;
    M([
        m[0] * s,
        m[1] * s,
        m[2] * s,
        p.0,
        m[4] * s,
        m[5] * s,
        m[6] * s,
        p.1,
        m[8] * s,
        m[9] * s,
        m[10] * s,
        p.2,
    ])
}
