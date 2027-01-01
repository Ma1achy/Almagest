use crate::{bvh::*, vector::*};
use std::{cell::OnceCell, rc::Rc};
#[derive(Clone, Copy, PartialEq, Debug)] pub enum Kind {   Ground,   Leaf,   Water }
pub struct Raw { pub pos: Vec<V>, pub nrm: Vec<V>, pub col: Vec<[u8; 4]>, pub idx: Vec<[u32; 3]>, pub kind: Kind }
pub struct Mesh { pub pos: Vec<V>, pub nrm: Vec<V>, pub col: Vec<[u8; 4]>, pub idx: Vec<[u32; 3]>, pub kind: Kind, b: Bvh }
pub struct Inst { pub mesh: u32, inv: M, pub tint: V }
/// A shape a place may lay, cut when it is first asked for.
pub struct Shape { cut: Box<dyn Fn() -> Raw>, made: OnceCell<Mesh> }
impl Shape {
    pub fn new(cut: impl Fn() -> Raw + 'static) -> Shape { Shape { cut: Box::new(cut), made: OnceCell::new() } }
    pub fn mesh(&self) -> &Mesh { self.made.get_or_init(|| Mesh::new((self.cut)())) }
}
/// Where one of them lies: its number, its turn and place, its tint.
pub type Put = (u32, M, V);
pub struct Scene { pub shapes: Rc<Vec<Shape>>, pub inst: Vec<Inst>, b: Bvh }
#[derive(Clone, Copy)] pub struct Hit { pub t: f32, pub inst: u32, pub tri: u32, pub u: f32, pub v: f32 }
pub struct Surf {   pub own: V, pub big: f32, pub p: V, pub n: V, pub ng: V, pub col: V, pub w: f32, pub kind: Kind, pub back: bool }
pub const ONE: M = M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
#[inline] pub fn code(c: V, w: f32) -> [u8; 4] { let q = |x: f32| (sat(x).sqrt() * 255.0 + 0.5) as u8; [q(c.0), q(c.1), q(c.2), (sat(w) * 255.0 + 0.5) as u8] }
fn normals(pos: &[V], idx: &[[u32; 3]]) -> Vec<V> { let mut n = vec![V::default(); pos.len()]; for t in idx { let (a, b, c) = (pos[t[0] as usize], pos[t[1] as usize], pos[t[2] as usize]); let g = (b - a).cross(c - a); for &k in t { n[k as usize] += g; } } n.into_iter().map(|v| v.unit()).collect() }
impl Mesh { pub fn new(r: Raw) -> Mesh { let bx: Vec<Box3> = r.idx.iter().map(|t| { let mut b = Box3::NONE; for &k in t { b.pt(r.pos[k as usize]); } b }).collect(); let b = Bvh::new(&bx, 4); let idx: Vec<[u32; 3]> = b.order.iter().map(|&i| r.idx[i as usize]).collect(); let nrm = if r.nrm.is_empty() { normals(&r.pos, &idx) } else { r.nrm }; let mut b = b; b.order = vec![]; Mesh { pos: r.pos, nrm, col: r.col, idx, kind: r.kind, b } } }
pub fn par<T>(n: usize, f: impl Fn(usize) -> T) -> Vec<T> { (0..n).map(f).collect() }
impl Scene {
    pub fn over(shapes: &Rc<Vec<Shape>>, put: Vec<Put>) -> Scene { let bx: Vec<Box3> = put.iter().map(|(k, m, _)| { let h = shapes[*k as usize].mesh().b.all; if m.0 == ONE.0 { return h; } let mut o = Box3::NONE; for k in 0..8 { o.pt(m.pt(V(if k & 1 > 0 { h.a.0 } else { h.b.0 }, if k & 2 > 0 { h.a.1 } else { h.b.1 }, if k & 4 > 0 { h.a.2 } else { h.b.2 }))); } o }).collect(); let b = Bvh::new(&bx, 1); Scene { shapes: shapes.clone(), inst: put.into_iter().map(|(mesh, m, tint)| Inst { mesh, inv: m.inv(), tint }).collect(), b } }
    pub fn trace<const ANY: bool>(&self, o: V, d: V, tmin: f32, tmax: f32) -> Option<Hit> {
        let mut best = None; let mut far = tmax;
        self.b.walk(o, d, tmin, &mut far, |ii, _, far| { let iid = self.b.order[ii]; let i = &self.inst[iid as usize]; let m = self.shapes[i.mesh as usize].mesh(); if ANY && m.kind == Kind::Water { return false; } let (o2, d2) = (i.inv.pt(o), i.inv.dir(d));
            m.b.walk(o2, d2, tmin, far, |f, n, far| { for k in f..f + n { let t = m.idx[k]; let a = m.pos[t[0] as usize]; let e = m.pos[t[1] as usize] - a; let g = m.pos[t[2] as usize] - a; let p = d2.cross(g); let det = e.dot(p); if det == 0.0 { continue; } let iv = 1.0 / det; let s = o2 - a; let u = s.dot(p) * iv; if !(u >= 0.0 && u <= 1.0) { continue; } let c = s.cross(e); let v = d2.dot(c) * iv; if !(v >= 0.0 && u + v <= 1.0) { continue; } let t = g.dot(c) * iv; if t > tmin && t < *far { *far = t; best = Some(Hit { t, inst: iid, tri: k as u32, u, v }); if ANY { return true; } } } false }) });
        best
    }
    pub fn surf(&self, h: &Hit, o: V, d: V) -> Surf {
        let i = &self.inst[h.inst as usize]; let m = self.shapes[i.mesh as usize].mesh(); let t = m.idx[h.tri as usize]; let w = [1.0 - h.u - h.v, h.u, h.v]; let (mut n, mut c) = (V::default(), [0f32; 4]); for k in 0..3 { let q = t[k] as usize; n += m.nrm[q] * w[k]; for z in 0..3 { let x = m.col[q][z] as f32 * (1.0 / 255.0); c[z] += x * x * w[k]; } c[3] += m.col[q][3] as f32 * (w[k] / 255.0); }
        let a = m.pos[t[0] as usize]; let g = (m.pos[t[1] as usize] - a).cross(m.pos[t[2] as usize] - a); let mut ng = i.inv.tdir(g).unit(); let mut n = i.inv.tdir(n).unit(); let back = ng.dot(d) > 0.0; if back { ng = -ng; } if n.dot(ng) < 0.0 { n = -n; }
        let c1 = -n.dot(d); if c1 < 0.02 { n = (n - d * (0.02 - c1)).unit(); } let (own, big) = if i.inv.0 == ONE.0 { (V::default(), 0.0) } else { (i.inv.pt(o + d * h.t), 1.0 / V(i.inv.0[0], i.inv.0[4], i.inv.0[8]).len()) }; Surf { own, big, p: o + d * h.t, n, ng, col: V(c[0], c[1], c[2]) * i.tint, w: c[3], kind: m.kind, back }
    }
}
