//! A place asked for piece by piece: the ground at any points, the pieces of one size in any box. The steps and numbers are those of `scenes::make`, which
//! lays all that one camera sees; here nothing hangs on a camera, so the answer for a box is the same whoever asks. Each step names the line it follows.
use crate::{draw::*, kinds::*, land::G, m::*, paint::*, pat::*, place::*, scenes::*, stone::*};
use std::collections::HashMap;

/// Sizes of a body by its width: 0 over 1.2 m, 1 over 0.25 m, 2 over 5 cm, 3 finer (scenes::bin). For each: how many shapes a kind has, and the width at which they are made, m.
const MANY: [u32; 4] = [6, 8, 12, 12]; const WIDE: [f32; 4] = [2.0, 0.5, 0.11, 0.02];
fn bin(d: f32) -> usize { if d > 1.2 { 0 } else if d > 0.25 { 1 } else if d > 0.05 { 2 } else { 3 } }
/// Shapes a population has: 48 numbers for each kind in it, not all used.
pub const EACH: u32 = 48;
/// Faces across a body that pieces are laid on. The one that is drawn is finer; its top differs by under a hundredth of its width.
const COARSE: usize = 26;
/// The class of a body put down by hand: none of the lattice's.
const HAND: u32 = 99;

pub struct Site { pub p: &'static Place<'static>, grit: Grit<'static, 'static>, of: Vec<(usize, Past)>, first: Vec<u32>, lib: HashMap<u32, Body> }
/// A piece at rest, and the class it is of.
#[derive(Clone, Copy)] pub struct Laid { pub s: Stone, pub class: u32 }
impl Site {
    pub fn new(p: Place<'static>) -> Site { let p: &'static Place<'static> = Box::leak(Box::new(p)); let mut of = vec![]; let mut first = vec![]; for l in &p.loads { first.push(of.len() as u32); for q in &l.of { of.push((kind(q.0), q.2)); } } Site { grit: Grit::new(&p.loads, p.weather), p, of, first, lib: HashMap::new() } }
    pub fn shapes(&self) -> u32 { self.of.len() as u32 * EACH }
    /// The body of a shape (scenes::make, `keys`).
    pub fn solid(&self, id: u32) -> Solid { if id >= self.shapes() { return self.p.set[(id - self.shapes()) as usize].s.clone(); } let (kd, past) = self.of[(id / EACH) as usize]; let bn = (id % EACH / 12) as usize; Solid::new(kd, 1000 + 37 * kd as u32 + id % 12 * 7 + 100 * bn as u32, WIDE[bn], past) }
    fn body(&mut self, id: u32) -> &Body { if !self.lib.contains_key(&id) { let b = Body::new(self.solid(id), if id >= self.shapes() { self.p.set[(id - self.shapes()) as usize].n.min(2 * COARSE) } else { COARSE }); self.lib.insert(id, b); } &self.lib[&id] }
    /// Bodies put down by hand, at rest (scenes::make, the first loop). Their shapes are counted after all others.
    pub fn hand(&mut self) -> Vec<Stone> { let p = self.p; let base = &*p.base; let first = self.shapes(); (0..p.set.len()).map(|i| { let q = &p.set[i]; let up = V(q.lean.0, q.lean.1, 1.0).unit(); let (a, b) = basis(up); let ax = a * q.yaw.cos() + b * q.yaw.sin(); let half = q.s.half(); let mut s = Stone { p: V(q.at.0, q.at.1, 0.0), d: q.d, rows: [ax, up.cross(ax), up], half, shape: first + i as u32, h: hash(i as i32, 1, 2, 9), tone: if p.set.len() > 40 { 1.6 * bit(hash(i as i32, 1, 2, 9), 24) - 0.8 } else { 0.0 }, sunk: 0.0 }; let foot = s.foot(); s.p.2 = q.z.unwrap_or_else(|| base(q.at.0, q.at.1) + foot * (1.0 - 2.0 * q.sink)); s.sunk = q.sink * foot; s }).collect() }
    /// Every piece at least `least` wide that touches the box, at rest.
    pub fn laid(&mut self, b: [f32; 4], least: f32) -> (Strewn, Vec<u32>) {
        let p = self.p; let hand = self.hand(); let base = &*p.base; let mut st = Strewn::default(); let mut class_of: Vec<u32> = vec![]; for s in hand { st.add(s); class_of.push(HAND); } let mid = (0.5 * (b[0] + b[2]), 0.5 * (b[1] + b[3])); let round = 0.5 * (b[2] - b[0]).hypot(b[3] - b[1]);
        for (li, L) in p.loads.iter().enumerate() { let t: f32 = L.of.iter().map(|q| q.1).sum(); for l in 0..22u32 { let D = class(l); if D < L.least || D < least { break; } if D * 0.5 > L.top { continue; }
            // what may carry or hold back a piece of the box lies within a few widths of it
            let grow = 2.5 * D; let mut got: Vec<Lot> = vec![]; around(l, mid.0, mid.1, round + grow, L.seed, |q| { if q.x < b[0] - grow || q.x > b[2] + grow || q.y < b[1] - grow || q.y > b[3] + grow || q.d > L.top || q.d < L.least || q.d < least { return; } if there(q.h, (L.law.share(D) * (L.where_)(q.x, q.y, D)).min(0.42)) { got.push(q); } });
            got.sort_by(|a, b| b.d.partial_cmp(&a.d).unwrap().then(a.h.cmp(&b.h))); for lot in got { let mut r = bit(lot.h, 5) * t; let mut k = 0; for (i, q) in L.of.iter().enumerate() { if r <= q.1 { k = i; break; } r -= q.1; k = i; }
                let bn = bin(lot.d); let v = (bit(lot.h, 6) * MANY[bn] as f32) as u32; let id = (self.first[li] + k as u32) * EACH + 12 * bn as u32 + v; let mut s = drop(&st, base, lot, self.solid(id).half(), L.rest); s.shape = id; if !p.set.is_empty() && s.p.2 - base(s.p.0, s.p.1) > 0.9 * s.d + 0.03 { continue; } st.add(s); class_of.push(l); } } }
        self.settle(&mut st, &mut class_of); (st, class_of)
    }
    /// Pieces that came to rest on others are put down on their true faces, largest first; one that finds no hold is not kept. Then those on the ground alone are let down onto it as drawn.
    fn settle(&mut self, st: &mut Strewn, class_of: &mut Vec<u32>) {
        let p = self.p; let base = &*p.base; let mut keep = vec![true; st.all.len()]; let mut order: Vec<usize> = (0..st.all.len()).collect(); order.sort_by(|&a, &b| st.all[b].d.partial_cmp(&st.all[a].d).unwrap()); let mut done = vec![false; st.all.len()];
        let hand = p.set.len(); for i in 0..hand { done[i] = true; }
        for i in order { if i < hand { continue; } let s = st.all[i]; let g = base(s.p.0, s.p.1); let mut held: Vec<u32> = vec![]; st.near_ids(s.p.0, s.p.1, s.d * 0.5, &mut held); held.retain(|&k| done[k as usize] && keep[k as usize] && k as usize != i && (st.all[k as usize].p - s.p).len() < 0.9 * (st.all[k as usize].d + s.d)); done[i] = true; if held.is_empty() { continue; }
            for &k in &held { self.body(st.all[k as usize].shape); } let lib = &self.lib;
            if p.water.is_some() && bit(s.h, 28) < 0.93 && held.iter().any(|&k| { let q = &st.all[k as usize]; q.d > 2.6 * s.d && lib[&q.shape].over(q, s.p.0, s.p.1).map_or(false, |t| t > g + 0.3 * s.d) }) { keep[i] = false; continue; }
            let e = 0.24 * s.d; let at = |x: f32, y: f32| { let mut z = base(x, y); for &k in &held { let q = &st.all[k as usize]; if let Some(t) = lib[&q.shape].over(q, x, y) { z = z.max(t); } } z }; let mut m = [at(s.p.0, s.p.1), at(s.p.0 + e, s.p.1), at(s.p.0 - e, s.p.1), at(s.p.0, s.p.1 + e), at(s.p.0, s.p.1 - e)]; let mid = m[0]; m.sort_by(|a, b| a.partial_cmp(b).unwrap());
            let hung = s.p.2 - s.foot() > m[4] + 0.03 * s.d; if m[4] - g < 0.02 * s.d { if hung { let q = &mut st.all[i]; q.p.2 = g + s.foot() * 0.8; q.sunk = 0.2 * s.foot(); } continue; } if m[3] - m[1] > 0.75 * s.d { if m[3] - g > 1.2 * s.d || hung { keep[i] = false; } continue; } let foot = s.foot(); let z = 0.5 * (m[2] + mid.min(m[3])) + foot * 0.84; let q = &mut st.all[i]; q.p.2 = z; q.sunk = 0.16 * foot; }
        let mut nst = Strewn::default(); let mut cls = vec![]; for (i, s) in st.all.iter().enumerate() { if keep[i] { nst.add(*s); cls.push(class_of[i]); } } *st = nst; *class_of = cls;
        // The old sheet was as fine as the picture's pixel; here the ground is asked at the piece's own scale.
        let mut fall = vec![]; for (i, s) in st.all.iter().enumerate() { if i < hand { continue; } let e = 0.24 * s.d; let foot = s.p.2 - s.foot(); let at = |x: f32, y: f32| (p.ground)(x, y, 0.05 * s.d, &self.grit, st).z; let c = [(0.0, 0.0), (e, 0.0), (-e, 0.0), (0.0, e), (0.0, -e)]; let z = c.iter().map(|q| at(s.p.0 + q.0, s.p.1 + q.1)).fold(-1e9f32, f32::max); let gap = foot - z; if gap < 0.03 * s.d || gap > 1.2 * s.d { continue; }
            let mut ids = vec![]; st.near_ids(s.p.0, s.p.1, 0.5 * s.d, &mut ids); let lib = &self.lib; if ids.iter().any(|&k| k as usize != i && { let q = &st.all[k as usize]; c.iter().any(|c| lib.get(&q.shape).and_then(|b| b.over(q, s.p.0 + c.0, s.p.1 + c.1)).map_or(false, |t| t > z + 0.05 * s.d && t < s.p.2 + 0.3 * s.d)) }) { continue; } fall.push((i, gap + 0.05 * s.d)); }
        for (i, g) in fall { st.all[i].p.2 -= g; }
    }
    /// Pieces whose lattice place lies in the box, of one class.
    pub fn pieces(&mut self, b: [f32; 4], l: u32) -> Vec<Stone> { let (st, cls) = self.laid(b, 0.5 * class(l)); st.all.iter().zip(&cls).filter(|(s, c)| **c == l && s.p.0 >= b[0] && s.p.0 < b[2] && s.p.1 >= b[1] && s.p.1 < b[3]).map(|q| *q.0).collect() }
    /// Half axes of a shape, shares of its width, and the mean colour of its kind lying about here.
    pub fn plain(&self, id: u32) -> (V, V) { if id >= self.shapes() { let s = self.solid(id); return (s.half(), mean(s.k, &self.p.weather, s.past.age)); } let (kd, past) = self.of[(id / EACH) as usize]; (self.solid(id).half(), mean(kd, &self.p.weather, past.age)) }
    /// The ground at points whose samples are `fp` wide. Pieces over `SOLID` samples wide are bodies: the soil banks against them; the finer ones are bumps in it.
    pub fn ground(&mut self, at: &[(f32, f32)], fp: f32) -> Vec<G> { let mut b = [1e9f32, 1e9, -1e9, -1e9]; for q in at { b = [b[0].min(q.0), b[1].min(q.1), b[2].max(q.0), b[3].max(q.1)]; } let least = SOLID * fp; let (st, _) = if least < 4.0 { self.laid(b, least) } else { (Strewn::default(), vec![]) }; at.iter().map(|q| (self.p.ground)(q.0, q.1, fp, &self.grit, &st)).collect() }
    /// A body met along each way from its middle: place (shares of its width), outward side, colour without the dust of level faces, dullness, and how sheltered and how worn it is there. Ways are stretched to its own axes.
    pub fn skin(&self, id: u32, ways: &[V], across: f32) -> Vec<Point> {
        let s = self.solid(id); let h = s.half(); let w = Weather { dust: 0.0, ..self.p.weather }; let step = across; let fp = across * s.size;
        ways.iter().map(|u| { let d = V(u.0 * h.0, u.1 * h.1, u.2 * h.2).unit(); let mut out = 1.3 * h.0.max(h.1).max(h.2); let f = |r: f32| s.d(d * r, step); let mut inn = out; for _ in 0..200 { let v = f(inn); if v < 0.0 { break; } out = inn; inn -= (0.6 * v).max(0.004); if inn < 0.02 { inn = 0.02; break; } } for _ in 0..14 { let m = 0.5 * (inn + out); if f(m) < 0.0 { inn = m; } else { out = m; } }
            let p = d * inn; let e = step * 0.55; let g = V(s.d(p + V(e, 0.0, 0.0), step) - s.d(p - V(e, 0.0, 0.0), step), s.d(p + V(0.0, e, 0.0), step) - s.d(p - V(0.0, e, 0.0), step), s.d(p + V(0.0, 0.0, e), step) - s.d(p - V(0.0, 0.0, e), step)); let n = if g.len() > 1e-9 { g.unit() } else { d };
            // as stone::mesh keeps them: small and broad shelter, wear of the edge
            let o = |r: f32| sat((r - s.d(p + n * r, step)) / r * 0.9); let edge = sat(sat((0.05 + s.d(p - n * 0.05, step)) / 0.05) * 1.6); self.painted(&s, &w, p, n, o(0.035), o(0.12), edge, fp) }).collect()
    }
    /// The maker's own mesh of a shape, `n` cells along its long axis (stone::mesh), painted at its corners.
    pub fn cast(&self, id: u32, n: usize) -> (Vec<Point>, Vec<[u32; 3]>) { let s = self.solid(id); let w = Weather { dust: 0.0, ..self.p.weather }; let k = mesh(&s, n); let q = |x: u8| x as f32 / 255.0; ((0..k.pos.len()).map(|i| self.painted(&s, &w, k.pos[i], k.nrm[i], q(k.col[i][0]), q(k.col[i][1]), q(k.col[i][2]), s.size / n as f32)).collect(), k.idx) }
    fn painted(&self, s: &Solid, w: &Weather, p: V, n: V, hollow: f32, broad: f32, edge: f32, fp: f32) -> Point { let K = &KINDS[s.k];
            let ask = Ask { m: p * s.size, t: s.along(p), lam: if K.cross > 0.0 { Some(s.lamina(p)) } else { None }, up: n.2, hollow, broad, edge, fp, seed: s.seed, age: s.past.age, fresh: if K.parts == Parts::Shell || K.name == "flint" { s.bitten(p) } else { s.bitten(p) * bit(s.seed, 7) }, vein: s.vein(p), tone: 0.0, high: 1e3 };
            let q = rock(s.k, &ask, w);
            // Dust in what is sheltered goes with the shape and is laid here; the dust on level faces waits until it is known how the piece lies (the last lines of paint::rock).
            let f = sat(self.p.weather.dust * (0.85 * hollow * smooth(-0.3, 0.4, n.2) + 0.10)) * 0.95; let c = mix(q.c, self.p.weather.dust_c, f); Point { p, n, c, a: q.a + (1.0 - q.a) * f, hollow, edge } }
}
pub struct Point { pub p: V, pub n: V, pub c: V, pub a: f32, pub hollow: f32, pub edge: f32 }
