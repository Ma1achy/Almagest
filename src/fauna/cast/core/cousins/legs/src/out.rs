//! The file of animals that the picture tool lays into a scene: materials, meshes, coats of hair, placements.
use crate::m::*;
use std::io::Write;
#[derive(Clone, Copy)] pub struct Mat { pub kind: f32, pub refl: V, pub tran: V, pub rough: f32, pub f0: f32, pub bump: f32, pub spot: f32 }
#[derive(Clone, Default)] pub struct Geo { pub p: Vec<V>, pub n: Vec<V>, pub uv: Vec<[f32; 2]>, pub col: Vec<[u8; 4]>, pub f: Vec<[u32; 3]>, pub m: Vec<u32> }
impl Geo {
    pub fn vert(&mut self, p: V, n: V, uv: [f32; 2], c: V) -> u32 { self.p.push(p); self.n.push(n); self.uv.push(uv); let q = |x: f32| (x * 128.0).max(0.0).min(255.0) as u8; self.col.push([q(c.0), q(c.1), q(c.2), 128]); self.p.len() as u32 - 1 }
    pub fn tri(&mut self, a: u32, b: u32, c: u32, m: u32) { self.f.push([a, b, c]); self.m.push(m); }
    pub fn add(&mut self, o: &Geo, m: &M) { let b = self.p.len() as u32; let i = m.inv(); for k in 0..o.p.len() { self.p.push(m.pt(o.p[k])); self.n.push(i.tdir(o.n[k]).unit()); } self.uv.extend_from_slice(&o.uv); self.col.extend_from_slice(&o.col); self.f.extend(o.f.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b])); self.m.extend_from_slice(&o.m); }
}
/// One strand: four points, thickness at the root (it tapers to a point), colour at root and tip (coded as the square root, 255 = 1).
#[derive(Clone, Copy)] pub struct Hair { pub p: [V; 4], pub r: f32, pub a: [u8; 4], pub b: [u8; 4] }
pub fn code(c: V) -> [u8; 4] { let q = |x: f32| (x.max(0.0).sqrt() * 255.0 + 0.5).min(255.0) as u8; [q(c.0), q(c.1), q(c.2), 0] }
#[derive(Default)] pub struct Pack { pub mat: Vec<Mat>, pub geo: Vec<Geo>, pub fur: Vec<Vec<Hair>>, /** (is hair, which, place) */ pub put: Vec<(bool, u32, M)>, /** Feet on the ground: place, and how far they press plants aside. */ pub press: Vec<V> }
impl Pack {
    pub fn material(&mut self, m: Mat) -> u32 { self.mat.push(m); self.mat.len() as u32 - 1 }
    pub fn write(&self, path: &str) {
        let mut b: Vec<u8> = b"ANI1".to_vec(); fn u(b: &mut Vec<u8>, v: u32) { b.extend_from_slice(&v.to_le_bytes()) } fn f(b: &mut Vec<u8>, v: f32) { b.extend_from_slice(&v.to_le_bytes()) } fn v3(b: &mut Vec<u8>, v: V) { f(b, v.0); f(b, v.1); f(b, v.2) }
        u(&mut b, self.press.len() as u32); for p in &self.press { v3(&mut b, *p); }
        u(&mut b, self.mat.len() as u32); for m in &self.mat { f(&mut b, m.kind); v3(&mut b, m.refl); v3(&mut b, m.tran); for x in [m.rough, m.f0, 0.0, 8.0, 0.0, m.bump, 0.0, m.spot, 0.0] { f(&mut b, x); } }
        u(&mut b, self.geo.len() as u32); for g in &self.geo { u(&mut b, g.p.len() as u32); u(&mut b, g.f.len() as u32); for p in &g.p { v3(&mut b, *p); } for p in &g.n { v3(&mut b, *p); } for q in &g.uv { f(&mut b, q[0]); f(&mut b, q[1]); } for c in &g.col { b.extend_from_slice(c); } for t in &g.f { for k in t { u(&mut b, *k); } } for m in &g.m { u(&mut b, *m); } }
        u(&mut b, self.fur.len() as u32); for h in &self.fur { u(&mut b, h.len() as u32); for s in h { for p in s.p { v3(&mut b, p); } f(&mut b, s.r); b.extend_from_slice(&s.a); b.extend_from_slice(&s.b); } }
        u(&mut b, self.put.len() as u32); for (h, i, m) in &self.put { u(&mut b, *i | if *h { 1 << 30 } else { 0 }); for x in m.0 { f(&mut b, x); } }
        std::fs::File::create(path).unwrap().write_all(&b).unwrap();
    }
}
