//! What there is: shapes, the places they stand in, what they are made of, and what glows.
use crate::bvh::*; use crate::m::*; use crate::net::*; use crate::stone::*;
/// Skins, by what rules them; a number of a block or a kind goes with it.
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Mat { Land, Stone(usize), Muscle, Crystal(u8), Reef(u8), Melt }
pub struct Shape { pub m: Mesh, pub b: Bvh }
impl Shape { pub fn new(m: Mesh) -> Shape { let bx: Vec<Box3> = m.t.iter().map(|t| { let mut b = Box3::NONE; for i in t { b.pt(m.p[*i as usize]); } b }).collect(); let b = Bvh::new(&bx, 4); Shape { m, b } } }
#[derive(Clone)] pub struct Item { pub shape: usize, pub m: M, pub inv: M, pub mat: Mat, /** m per unit of shape */ pub size: f32, /** warmer than its air, K */ pub warm: f32, /** luck of this one, 0..1 */ pub luck: f32, /** m/s */ pub vel: V, /** dust lying on it, 0..1 */ pub dust: f32 }
#[derive(Clone, Copy, Debug)] pub struct Lamp { pub p: V, pub n: V, pub area: f32, pub half: f32, pub l: V, /** the same at 2.3 um */ pub hot: f32 }
#[derive(Clone, Copy)] pub struct Hit { pub t: f32, pub item: u32, pub tri: u32, pub u: f32, pub v: f32 }
#[derive(Default)] pub struct Scene { pub shapes: Vec<Shape>, pub items: Vec<Item>, pub top: Option<Bvh>, pub blocks: Vec<Block>, pub lamps: Vec<Lamp>, pub sum: Vec<f32> }
impl Item { pub fn new(shape: usize, m: M, mat: Mat) -> Item { Item { shape, m, inv: m.inv(), mat, size: 1.0, warm: 0.0, luck: 0.5, vel: V::default(), dust: 0.3 } } }
impl Scene {
    pub fn add(&mut self, m: Mesh) -> usize { self.shapes.push(Shape::new(m)); self.shapes.len() - 1 }
    pub fn seal(&mut self) { let bx: Vec<Box3> = self.items.iter().map(|i| { let a = self.shapes[i.shape].b.all; let mut b = Box3::NONE; for k in 0..8 { b.pt(i.m.pt(V(if k & 1 > 0 { a.a.0 } else { a.b.0 }, if k & 2 > 0 { a.a.1 } else { a.b.1 }, if k & 4 > 0 { a.a.2 } else { a.b.2 }))); } b }).collect(); self.top = Some(Bvh::new(&bx, 1)); let mut s = 0.0; self.sum = self.lamps.iter().map(|l| { s += l.l.lum() * l.area; s }).collect(); }
    #[inline] pub fn hit(&self, o: V, d: V, tmin: f32, tmax: f32) -> Option<Hit> {
        let top = self.top.as_ref().unwrap(); let mut best = None; let mut far = tmax;
        top.walk(o, d, tmin, &mut far, |f, n, far| { for q in f..f + n { let k = top.order[q]; let it = &self.items[k as usize]; let s = &self.shapes[it.shape]; let (oo, dd) = (it.inv.pt(o), it.inv.dir(d));
            s.b.walk(oo, dd, tmin, far, |a, c, far| { for r in a..a + c { let ti = s.b.order[r]; let t = &s.m.t[ti as usize]; let (p0, p1, p2) = (s.m.p[t[0] as usize], s.m.p[t[1] as usize], s.m.p[t[2] as usize]); if let Some((t, u, v)) = tri(oo, dd, p0, p1, p2) { if t > tmin && t < *far { *far = t; best = Some(Hit { t, item: k, tri: ti, u, v }); } } } false }); } false }); best
    }
    #[inline] pub fn blocked(&self, o: V, d: V, tmin: f32, tmax: f32) -> bool {
        let top = self.top.as_ref().unwrap(); let mut far = tmax;
        top.walk(o, d, tmin, &mut far, |f, n, far| { for q in f..f + n { let it = &self.items[top.order[q] as usize]; if let Mat::Crystal(_) = it.mat { continue; } let s = &self.shapes[it.shape]; let (oo, dd) = (it.inv.pt(o), it.inv.dir(d)); if s.b.walk(oo, dd, tmin, far, |a, c, far| { for r in a..a + c { let t = &s.m.t[s.b.order[r] as usize]; if let Some((t, _, _)) = tri(oo, dd, s.m.p[t[0] as usize], s.m.p[t[1] as usize], s.m.p[t[2] as usize]) { if t > tmin && t < *far { return true; } } } false }) { return true; } } false })
    }
    /// Normals of the skin and of the flat face, in the world, and the place in the shape.
    pub fn at(&self, h: &Hit, o: V, d: V) -> (V, V, V, V) { let it = &self.items[h.item as usize]; let s = &self.shapes[it.shape].m; let t = s.t[h.tri as usize]; let w = 1.0 - h.u - h.v; let (a, b, c) = (t[0] as usize, t[1] as usize, t[2] as usize); let n = s.n[a] * w + s.n[b] * h.u + s.n[c] * h.v; let g = (s.p[b] - s.p[a]).cross(s.p[c] - s.p[a]); let q = s.p[a] * w + s.p[b] * h.u + s.p[c] * h.v; let mut n = it.inv.tdir(n).unit(); let mut g = it.inv.tdir(g).unit(); if g.dot(n) < 0.0 { g = -g; } if g.dot(d) > 0.0 && !matches!(it.mat, Mat::Crystal(_)) { g = -g; n = -n; } (o + d * h.t, n, g, q) }
}
#[inline(always)] fn tri(o: V, d: V, a: V, b: V, c: V) -> Option<(f32, f32, f32)> { let (e, f) = (b - a, c - a); let p = d.cross(f); let det = e.dot(p); if det.abs() < 1e-20 { return None; } let i = 1.0 / det; let s = o - a; let u = s.dot(p) * i; if !(0.0..=1.0).contains(&u) { return None; } let q = s.cross(e); let v = d.dot(q) * i; if v < 0.0 || u + v > 1.0 { return None; } Some((f.dot(q) * i, u, v)) }
pub fn place(p: V, yaw: f32, tilt: V, s: f32) -> M { let r = turn_about(V(0.0, 0.0, 1.0), V::default(), yaw); let l = tilt.len(); let q = if l > 1e-5 { mul(&turn_about(tilt * (1.0 / l), V::default(), l), &r) } else { r }; let m = q.0; M([m[0] * s, m[1] * s, m[2] * s, p.0, m[4] * s, m[5] * s, m[6] * s, p.1, m[8] * s, m[9] * s, m[10] * s, p.2]) }
