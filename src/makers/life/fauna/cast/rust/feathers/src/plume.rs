use crate::m::*;

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub enum Part {
    #[default]
    Vane,
    Shaft,
    Down,
    Sheath,
}

#[derive(Clone, Copy, Debug)]
pub struct Feather {
    pub tract: u16,
    pub index: u16,
    pub side: f32,
    pub seed: u32,
    pub at: V,
    pub head: V,
    pub len: f32,
    pub half: f32,
    pub wet: f32,
    pub wear: f32,
}
impl Default for Feather {
    fn default() -> Self {
        Feather {
            tract: 0,
            index: 0,
            side: 1.0,
            seed: 0,
            at: V::all(0.0),
            head: V::all(0.0),
            len: 0.01,
            half: 0.004,
            wet: 0.0,
            wear: 0.0,
        }
    }
}
impl Feather {
    pub fn own(&self, k: u32) -> f32 {
        let mut h = self.seed.wrapping_mul(0x9E3779B1) ^ k.wrapping_mul(0x85EBCA77);
        h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
        h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
        ((h ^ (h >> 15)) & 0xffffff) as f32 / 16777216.0
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Barb {
    pub feather: u32,
    pub first: u32,
    pub n: u8,
    pub part: Part,

    pub from: f32,
    pub to: f32,
    pub out: f32,
    pub bend: f32,
}
impl Barb {
    #[inline]
    pub fn at(&self, s: f32) -> (f32, f32) {
        let b = self.bend;
        (self.from + (self.to - self.from) * ((1.0 - b) * s + b * s * s), self.out * ((1.0 + b) * s - b * s * s))
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Pt {
    pub p: V,
    pub s: V,
}

#[derive(Default, Clone)]
pub struct Plume {
    pub feathers: Vec<Feather>,
    pub barbs: Vec<Barb>,
    pub pts: Vec<Pt>,
}
impl Plume {
    pub fn join(&mut self, o: Plume) {
        let (f, p) = (self.feathers.len() as u32, self.pts.len() as u32);
        self.feathers.extend(o.feathers);
        self.barbs.extend(o.barbs.into_iter().map(|mut b| {
            b.feather += f;
            b.first += p;
            b
        }));
        self.pts.extend(o.pts);
    }
}
pub fn par<T>(n: usize, f: impl Fn(usize) -> T) -> Vec<T> {
    (0..n).map(f).collect()
}
