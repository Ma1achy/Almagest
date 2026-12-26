// Meshes with colour at their corners, copies of them, and rays through both.
use crate::{bvh::*, m::*};
#[derive(Clone, Copy, PartialEq, Debug)] pub enum Kind { /** colour, and in the fourth byte the share of snow */ Ground, /** thin: passes light of its own colour */ Leaf, /** smooth water; the fourth byte is unused */ Water }
pub struct Raw { pub pos: Vec<V>, pub nrm: Vec<V>, pub col: Vec<[u8; 4]>, pub idx: Vec<[u32; 3]>, pub kind: Kind }
pub struct Mesh { pub pos: Vec<V>, pub nrm: Vec<V>, pub col: Vec<[u8; 4]>, pub idx: Vec<[u32; 3]>, pub kind: Kind, b: Bvh }
pub struct Inst { pub mesh: u32, inv: M, pub tint: V }
#[derive(Default)] pub struct Build { pub mesh: Vec<Mesh>, pub put: Vec<(u32, M, V)> }
pub struct Scene { pub mesh: Vec<Mesh>, pub inst: Vec<Inst>, b: Bvh }
#[derive(Clone, Copy)] pub struct Hit { pub t: f32, pub inst: u32, pub tri: u32, pub u: f32, pub v: f32 }
pub struct Surf { /** place in the piece's own frame, and how large it was made; 0 for the land */ pub own: V, pub big: f32, pub p: V, pub n: V, pub ng: V, pub col: V, pub w: f32, pub kind: Kind, pub back: bool }
pub const ONE: M = M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
#[inline] pub fn code(c: V, w: f32) -> [u8; 4] { let q = |x: f32| (sat(x).sqrt() * 255.0 + 0.5) as u8; [q(c.0), q(c.1), q(c.2), (sat(w) * 255.0 + 0.5) as u8] }
fn normals(pos: &[V], idx: &[[u32; 3]]) -> Vec<V> { let mut n = vec![V::default(); pos.len()]; for t in idx { let (a, b, c) = (pos[t[0] as usize], pos[t[1] as usize], pos[t[2] as usize]); let g = (b - a).cross(c - a); for &k in t { n[k as usize] += g; } } n.into_iter().map(|v| v.unit()).collect() }
impl Mesh { pub fn new(r: Raw) -> Mesh { let bx: Vec<Box3> = r.idx.iter().map(|t| { let mut b = Box3::NONE; for &k in t { b.pt(r.pos[k as usize]); } b }).collect(); let b = Bvh::new(&bx, 4); let idx: Vec<[u32; 3]> = b.order.iter().map(|&i| r.idx[i as usize]).collect(); let nrm = if r.nrm.is_empty() { normals(&r.pos, &idx) } else { r.nrm }; let mut b = b; b.order = vec![]; Mesh { pos: r.pos, nrm, col: r.col, idx, kind: r.kind, b } } pub fn hull(&self) -> Box3 { self.b.all } }
/// Runs f over 0..n on every core and keeps the order.
pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> { if cfg!(target_arch = "wasm32") { return (0..n).map(f).collect() } let next = std::sync::atomic::AtomicUsize::new(0); let w = std::thread::available_parallelism().map(|x| x.get()).unwrap_or(4); let mut all: Vec<(usize, T)> = std::thread::scope(|s| { let h: Vec<_> = (0..w).map(|_| s.spawn(|| { let mut o = vec![]; loop { let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= n { break o; } o.push((i, f(i))); } })).collect(); h.into_iter().flat_map(|h| h.join().unwrap()).collect() }); all.sort_by_key(|x| x.0); all.into_iter().map(|x| x.1).collect() }
impl Build {
    pub fn add(&mut self, r: Raw) -> u32 { self.mesh.push(Mesh::new(r)); self.mesh.len() as u32 - 1 }
    pub fn put(&mut self, mesh: u32, m: M, tint: V) { self.put.push((mesh, m, tint)); }
    /// A sheet of w x h points, cut into tiles so that every core can build. `keep` drops faces; normals come from the whole sheet, so no seam shows.
    pub fn sheet(&mut self, w: usize, h: usize, pos: &[V], col: &[[u8; 4]], flip: bool, kind: Kind, keep: impl Fn(usize) -> bool + Sync) {
        let at = |i: usize, j: usize| pos[j * w + i]; let nrm: Vec<V> = par(h, |j| (0..w).map(|i| { let a = at((i + 1).min(w - 1), j) - at(i.max(1) - 1, j); let b = at(i, (j + 1).min(h - 1)) - at(i, j.max(1) - 1); let n = a.unit().cross(b.unit()).unit(); if flip { -n } else { n } }).collect::<Vec<_>>()).concat();
        let t = 160; let (tw, th) = ((w - 2) / t + 1, (h - 2) / t + 1); let made = par(tw * th, |q| { let (i0, j0) = (q % tw * t, q / tw * t); let (i1, j1) = ((i0 + t).min(w - 1), (j0 + t).min(h - 1)); let n = i1 - i0 + 1; let mut r = Raw { pos: vec![], nrm: vec![], col: vec![], idx: vec![], kind };
            for j in j0..=j1 { let a = j * w; r.pos.extend_from_slice(&pos[a + i0..=a + i1]); r.nrm.extend_from_slice(&nrm[a + i0..=a + i1]); r.col.extend_from_slice(&col[a + i0..=a + i1]); }
            for j in 0..j1 - j0 { for i in 0..i1 - i0 { let g = (j + j0) * w + i + i0; if !(keep(g) || keep(g + 1) || keep(g + w) || keep(g + w + 1)) { continue; } let a = (j * n + i) as u32; let (b, c, d) = (a + 1, a + n as u32, a + n as u32 + 1); if (r.pos[a as usize] - r.pos[d as usize]).len() < (r.pos[b as usize] - r.pos[c as usize]).len() { r.idx.push([a, b, d]); r.idx.push([a, d, c]); } else { r.idx.push([a, b, c]); r.idx.push([b, d, c]); } } }
            if flip { for t in r.idx.iter_mut() { t.swap(1, 2); } } if r.idx.is_empty() { None } else { Some(Mesh::new(r)) } });
        for m in made.into_iter().flatten() { self.mesh.push(m); self.put.push((self.mesh.len() as u32 - 1, ONE, V::all(1.0))); }
    }
    /// A sheet that brings its own normals (water).
    pub fn sheet_with(&mut self, w: usize, h: usize, m: Raw) { let t = 160; let (tw, th) = ((w - 2) / t + 1, (h - 2) / t + 1); let made = par(tw * th, |q| { let (i0, j0) = (q % tw * t, q / tw * t); let (i1, j1) = ((i0 + t).min(w - 1), (j0 + t).min(h - 1)); let n = (i1 - i0 + 1) as u32; let mut r = Raw { pos: vec![], nrm: vec![], col: vec![], idx: vec![], kind: m.kind }; for j in j0..=j1 { let a = j * w; r.pos.extend_from_slice(&m.pos[a + i0..=a + i1]); r.nrm.extend_from_slice(&m.nrm[a + i0..=a + i1]); r.col.extend_from_slice(&m.col[a + i0..=a + i1]); } for j in 0..(j1 - j0) as u32 { for i in 0..(i1 - i0) as u32 { let a = j * n + i; r.idx.push([a, a + 1, a + n]); r.idx.push([a + 1, a + n + 1, a + n]); } } Mesh::new(r) }); for x in made { self.mesh.push(x); self.put.push((self.mesh.len() as u32 - 1, ONE, V::all(1.0))); } }
    pub fn done(self) -> Scene { let bx: Vec<Box3> = self.put.iter().map(|(k, m, _)| { let h = self.mesh[*k as usize].b.all; if m.0 == ONE.0 { return h; } let mut o = Box3::NONE; for k in 0..8 { o.pt(m.pt(V(if k & 1 > 0 { h.a.0 } else { h.b.0 }, if k & 2 > 0 { h.a.1 } else { h.b.1 }, if k & 4 > 0 { h.a.2 } else { h.b.2 }))); } o }).collect(); if std::env::var("BOXES").is_ok() { let bad = self.put.iter().filter(|p| p.1.0.iter().any(|v| !v.is_finite())).count(); eprintln!("bad matrices {bad}"); let mut lo = std::collections::BTreeMap::new(); for (q, p) in bx.iter().zip(&self.put) { let k = self.mesh[p.0 as usize].idx.len(); let e = lo.entry(k).or_insert((0usize, 1e9f32, -1e9f32)); e.0 += 1; e.1 = e.1.min(q.a.2); e.2 = e.2.max(q.b.2); } for (k, v) in lo { eprintln!("faces {k}: {v:?}"); } } let b = Bvh::new(&bx, 1); Scene { mesh: self.mesh, inst: self.put.into_iter().map(|(mesh, m, tint)| Inst { mesh, inv: m.inv(), tint }).collect(), b } }
}
impl Scene {
    pub fn tris(&self) -> (u64, u64) { (self.mesh.iter().map(|m| m.idx.len() as u64).sum(), self.inst.iter().map(|i| self.mesh[i.mesh as usize].idx.len() as u64).sum()) }
    /// Nearest hit, or any when ANY. ANY passes through water.
    pub fn trace<const ANY: bool>(&self, o: V, d: V, tmin: f32, tmax: f32) -> Option<Hit> {
        let mut best = None; let mut far = tmax;
        self.b.walk(o, d, tmin, &mut far, |ii, _, far| { let iid = self.b.order[ii]; let i = &self.inst[iid as usize]; let m = &self.mesh[i.mesh as usize]; if ANY && m.kind == Kind::Water { return false; } let (o2, d2) = (i.inv.pt(o), i.inv.dir(d));
            m.b.walk(o2, d2, tmin, far, |f, n, far| { for k in f..f + n { let t = m.idx[k]; let a = m.pos[t[0] as usize]; let e = m.pos[t[1] as usize] - a; let g = m.pos[t[2] as usize] - a; let p = d2.cross(g); let det = e.dot(p); if det == 0.0 { continue; } let iv = 1.0 / det; let s = o2 - a; let u = s.dot(p) * iv; if !(u >= 0.0 && u <= 1.0) { continue; } let c = s.cross(e); let v = d2.dot(c) * iv; if !(v >= 0.0 && u + v <= 1.0) { continue; } let t = g.dot(c) * iv; if t > tmin && t < *far { *far = t; best = Some(Hit { t, inst: iid, tri: k as u32, u, v }); if ANY { return true; } } } false }) });
        best
    }
    pub fn surf(&self, h: &Hit, o: V, d: V) -> Surf {
        let i = &self.inst[h.inst as usize]; let m = &self.mesh[i.mesh as usize]; let t = m.idx[h.tri as usize]; let w = [1.0 - h.u - h.v, h.u, h.v]; let (mut n, mut c) = (V::default(), [0f32; 4]); for k in 0..3 { let q = t[k] as usize; n += m.nrm[q] * w[k]; for z in 0..3 { let x = m.col[q][z] as f32 * (1.0 / 255.0); c[z] += x * x * w[k]; } c[3] += m.col[q][3] as f32 * (w[k] / 255.0); }
        let a = m.pos[t[0] as usize]; let g = (m.pos[t[1] as usize] - a).cross(m.pos[t[2] as usize] - a); let mut ng = i.inv.tdir(g).unit(); let mut n = i.inv.tdir(n).unit(); let back = ng.dot(d) > 0.0; if back { ng = -ng; } if n.dot(ng) < 0.0 { n = -n; }
        // a face seen edge on may have a corner normal that points away: lean it back
        let c1 = -n.dot(d); if c1 < 0.02 { n = (n - d * (0.02 - c1)).unit(); } let (own, big) = if i.inv.0 == ONE.0 { (V::default(), 0.0) } else { (i.inv.pt(o + d * h.t), 1.0 / V(i.inv.0[0], i.inv.0[4], i.inv.0[8]).len()) }; Surf { own, big, p: o + d * h.t, n, ng, col: V(c[0], c[1], c[2]) * i.tint, w: c[3], kind: m.kind, back }
    }
}
