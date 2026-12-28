use crate::vector::*;
#[derive(Clone, Copy)]
pub struct Mat {
    pub kind: f32,
    pub refl: V,
    pub tran: V,
    pub rough: f32,
    pub f0: f32,
    pub bump: f32,
    pub spot: f32,
}
#[derive(Clone, Default)]
pub struct Geo {
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub uv: Vec<[f32; 2]>,
    pub col: Vec<[u8; 4]>,
    pub f: Vec<[u32; 3]>,
    pub m: Vec<u32>,
}
impl Geo {
    pub fn vert(&mut self, p: V, n: V, uv: [f32; 2], c: V) -> u32 {
        self.p.push(p);
        self.n.push(n);
        self.uv.push(uv);
        let q = |x: f32| (x * 128.0).max(0.0).min(255.0) as u8;
        self.col.push([q(c.0), q(c.1), q(c.2), 128]);
        self.p.len() as u32 - 1
    }
    pub fn tri(&mut self, a: u32, b: u32, c: u32, m: u32) {
        self.f.push([a, b, c]);
        self.m.push(m);
    }
    pub fn add(&mut self, o: &Geo, m: &M) {
        let b = self.p.len() as u32;
        let i = m.inv();
        for k in 0..o.p.len() {
            self.p.push(m.pt(o.p[k]));
            self.n.push(i.tdir(o.n[k]).unit());
        }
        self.uv.extend_from_slice(&o.uv);
        self.col.extend_from_slice(&o.col);
        self.f.extend(o.f.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b]));
        self.m.extend_from_slice(&o.m);
    }
}
#[derive(Clone, Copy)]
pub struct Hair {
    pub p: [V; 4],
    pub r: f32,
    pub a: [u8; 4],
    pub b: [u8; 4],
}
pub fn code(c: V) -> [u8; 4] {
    let q = |x: f32| (x.max(0.0).sqrt() * 255.0 + 0.5).min(255.0) as u8;
    [q(c.0), q(c.1), q(c.2), 0]
}
#[derive(Default)]
pub struct Pack {
    pub mat: Vec<Mat>,
    pub geo: Vec<Geo>,
    pub fur: Vec<Vec<Hair>>,
    pub put: Vec<(bool, u32, M)>,
    pub press: Vec<V>,
}
impl Pack {
    pub fn material(&mut self, m: Mat) -> u32 {
        self.mat.push(m);
        self.mat.len() as u32 - 1
    }
}
