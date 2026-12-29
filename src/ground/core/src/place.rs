// Where loose pieces lie. One lattice for each halving of size, from boulders to grains; one law says what share of the ground each size covers.
// The same piece is a solid near the eye, a bump on the sheet farther off, then only its share of the colour. So nothing appears or changes on approach.
use crate::{m::*, pat::*};
use std::collections::HashMap;
/// Share of ground under pieces of widths D/2 to D.
#[derive(Clone, Copy)] pub enum Law { /** broken rock: number falls as width^-f up to the largest; cover is that of the octave below `big` */ Broken { big: f32, cover: f32, f: f32 }, /** counts from landers: k exp(-(1.79 + 0.152/k) D) (Golombek and Rapp 1997) */ Mars { k: f32 }, /** sorted by water or wind: a bell in the logarithm of width */ Sorted { mid: f32, wide: f32, cover: f32 } }
impl Law { pub fn share(&self, d: f32) -> f32 { match *self { Law::Broken { big, cover, f } => cover * (d / big).powf(2.0 - f) * smooth(2.0, 1.0, d / big), Law::Mars { k } => { if k < 1e-4 { return 0.0; } let q = 1.79 + 0.152 / k; k * ((-q * d * 0.5).exp() - (-q * d).exp()) } Law::Sorted { mid, wide, cover } => { let t = (d * 0.72 / mid).log2() / wide; cover * (-t * t).exp() } } } }
/// Width of the largest size class; each further class is half.
pub const TOP: f32 = 8.0;
/// A piece as the lattice gives it: place, width, number.
#[derive(Clone, Copy, Debug)] pub struct Lot { pub x: f32, pub y: f32, pub d: f32, pub h: u32 }
const S: f32 = 0.95;
fn turn(l: u32) -> (f32, f32) { let a = 0.7 + l as f32 * 1.234; (a.cos(), a.sin()) }
/// The piece of cell (i, j) of class l, and the largest share of ground its class can hold there.
pub fn lot(l: u32, i: i32, j: i32, seed: u32) -> Lot { let d = TOP * 0.5f32.powi(l as i32); let h = hash(i, j, l as i32, seed); let (c, s) = turn(l); let (u, v) = ((i as f32 + bit(h, 1)) * S * d, (j as f32 + bit(h, 2)) * S * d); Lot { x: u * c - v * s, y: u * s + v * c, d: d * (0.5 + 0.5 * bit(h, 3)), h } }
/// Is it there, where its class covers `share` of the ground? Mean area of a piece is 0.39 of the square of its class.
pub fn there(h: u32, share: f32) -> bool { bit(h, 4) < share * S * S / 0.36 }
pub fn class(l: u32) -> f32 { TOP * 0.5f32.powi(l as i32) }
/// Calls back for the cells of a class that touch a circle.
pub fn around(l: u32, x: f32, y: f32, r: f32, seed: u32, mut f: impl FnMut(Lot)) { let d = class(l) * S; let (c, s) = turn(l); let (u, v) = ((x * c + y * s) / d, (y * c - x * s) / d); let r = r / d + 0.01; for j in (v - r - 1.0).floor() as i32..=(v + r).floor() as i32 { for i in (u - r - 1.0).floor() as i32..=(u + r).floor() as i32 { f(lot(l, i, j, seed)); } } }
/// Pieces wider than this many pixels are solids.
pub const SOLID: f32 = 6.0;
/// A placed piece: a body in the shape library, turned and scaled.
#[derive(Clone, Copy, Debug)] pub struct Stone { pub p: V, pub d: f32, pub rows: [V; 3], pub half: V, pub shape: u32, pub h: u32, pub tone: f32, /** lowest point of the body under the ground beside it, m; negative would float */ pub sunk: f32 }
#[derive(Default)] pub struct Strewn { pub all: Vec<Stone>, map: HashMap<(i32, i32, i32), Vec<u32>>, lev: Vec<i32> }
impl Strewn {
    fn cell(d: f32) -> i32 { d.log2().ceil() as i32 }
    pub fn add(&mut self, s: Stone) { let l = Self::cell(s.d); if !self.lev.contains(&l) { self.lev.push(l); self.lev.sort_by(|a, b| b.cmp(a)); } let w = 2f32.powi(l) * 1.2; let k = self.all.len() as u32; let r = s.d * 1.45; for j in ((s.p.1 - r) / w).floor() as i32..=((s.p.1 + r) / w).floor() as i32 { for i in ((s.p.0 - r) / w).floor() as i32..=((s.p.0 + r) / w).floor() as i32 { self.map.entry((l, i, j)).or_default().push(k); } } self.all.push(s); }
    /// Pieces that may reach a point, none narrower than `dmin`.
    pub fn near(&self, x: f32, y: f32, dmin: f32, mut f: impl FnMut(&Stone)) { for &l in &self.lev { let w = 2f32.powi(l); if w < dmin { break; } let w = w * 1.2; if let Some(v) = self.map.get(&(l, (x / w).floor() as i32, (y / w).floor() as i32)) { for &k in v { f(&self.all[k as usize]); } } } }
    pub fn near_ids(&self, x: f32, y: f32, dmin: f32, out: &mut Vec<u32>) { for &l in &self.lev { let w = 2f32.powi(l); if w < dmin { break; } let w = w * 1.2; if let Some(v) = self.map.get(&(l, (x / w).floor() as i32, (y / w).floor() as i32)) { out.extend_from_slice(v); } } }
    /// Top of the heap at a point: the ground or the highest piece over it.
    pub fn top(&self, x: f32, y: f32, z: f32, dmin: f32) -> f32 { let mut o = z; self.near(x, y, dmin, |s| { if let Some(t) = s.top(x, y) { o = o.max(t); } }); o }
}
impl Stone {
    /// Height of the body over a point, taken as its egg.
    pub fn top(&self, x: f32, y: f32) -> Option<f32> { let h = self.half * (self.d * 0.93); let q = V(x - self.p.0, y - self.p.1, 0.0); let a = |v: V| V(v.dot(self.rows[0]) / h.0, v.dot(self.rows[1]) / h.1, v.dot(self.rows[2]) / h.2); let (o, u) = (a(q), a(V(0.0, 0.0, 1.0))); let (aa, bb, cc) = (u.dot(u), o.dot(u), o.dot(o) - 1.0); let e = bb * bb - aa * cc; if e < 0.0 { None } else { Some(self.p.2 + (-bb + e.sqrt()) / aa) } }
    /// Lowest point of the egg below its middle.
    pub fn foot(&self) -> f32 { let h = self.half * self.d; ((self.rows[0].2 * h.0).powi(2) + (self.rows[1].2 * h.1).powi(2) + (self.rows[2].2 * h.2).powi(2)).sqrt() }
    /// Distance outside the outline on the ground, in shares of the half width.
    pub fn out(&self, x: f32, y: f32) -> (f32, f32) { let v = V(x - self.p.0, y - self.p.1, 0.0); let h = self.half * self.d; let q = V(v.dot(self.rows[0]) / h.0, v.dot(self.rows[1]) / h.1, v.dot(self.rows[2]) / h.2 * 0.6); let l = q.len(); let r = v.len(); (r - r / l.max(1e-4), r) }
}
/// How pieces come to rest.
#[derive(Clone, Copy)] pub struct Rest { /** share of the height in the ground: least and most */ pub bury: (f32, f32), /** roll to the lowest place near, and lie on others */ pub heap: bool, /** random lean */ pub lean: f32, /** current that tilts flat pieces against it: rise over run, pointing downstream */ pub flow: (f32, f32), /** blocks still in place: direction of their joints, rad, and the dip of their beds */ pub joints: Option<(f32, f32, f32)> }
/// Puts one piece down on the heap.
pub fn drop(st: &Strewn, base: &dyn Fn(f32, f32) -> f32, lot: Lot, half: V, rest: Rest) -> Stone {
    let (d, h) = (lot.d, lot.h); let (mut x, mut y) = (lot.x, lot.y); let dm = d * 0.35; let e = 0.33 * d; let top = |x: f32, y: f32| st.top(x, y, base(x, y), dm);
    if rest.heap { for _ in 0..7 { let (gx, gy) = ((top(x + e, y) - top(x - e, y)) / (2.0 * e), (top(x, y + e) - top(x, y - e)) / (2.0 * e)); let g = gx.hypot(gy); if g < 0.35 { break; } let s = 0.22 * d / g.max(1.0); x -= gx * s; y -= gy * s; } }
    let zs = [top(x, y), top(x + e, y), top(x - e, y), top(x, y + e), top(x, y - e)]; let n = V(-(zs[1] - zs[2]) / (2.0 * e), -(zs[3] - zs[4]) / (2.0 * e), 1.0); let steep = (n.0 * n.0 + n.1 * n.1).sqrt(); let n = if steep > 1.0 { V(n.0 / steep, n.1 / steep, 1.0) } else { n };
    let r = |k: u32| 2.0 * bit(h, k) - 1.0; let flat = 1.0 - half.2 / half.0; let up = (n.unit() + V(r(20), r(21), 0.0) * rest.lean - V(rest.flow.0, rest.flow.1, 0.0) * flat).unit(); let (up, yaw0) = match rest.joints { Some((a, dx, dy)) => (V(dx + 0.05 * r(20), dy + 0.05 * r(21), 1.0).unit(), a + 1.5708 * (4.0 * bit(h, 26)).floor() + 0.16 * r(27)), None => (up, 0.0) }; let yaw = if rest.joints.is_some() { yaw0 } else { 6.2831853 * bit(h, 22) }; let yaw = if rest.flow != (0.0, 0.0) { rest.flow.1.atan2(rest.flow.0) + 1.5708 + 1.35 * r(23) } else { yaw }; let (a, b) = basis(up); let ax = a * yaw.cos() + b * yaw.sin(); let ay = up.cross(ax) * if bit(h, 29) < 0.5 { -1.0 } else { 1.0 }; // half the bodies are seen in a mirror
    let mut s = Stone { p: V(x, y, 0.0), d, rows: [ax, ay, up], half, shape: 0, h, tone: r(24), sunk: 0.0 }; let foot = s.foot(); if rest.joints.is_some() { let bury = rest.bury.0 + (rest.bury.1 - rest.bury.0) * bit(h, 25); s.p.2 = zs[0] + foot * (1.0 - 2.0 * bury); s.sunk = 2.0 * foot * bury; return s; } let mut m = zs; m.sort_by(|a, b| a.partial_cmp(b).unwrap()); let floor = 0.55 * m[2] + 0.45 * zs[0].min(m[3]); let bury = rest.bury.0 + (rest.bury.1 - rest.bury.0) * bit(h, 25).powf(1.4); s.p.2 = floor + foot * (1.0 - 2.0 * bury); s.sunk = zs[0].max(m[2]) - (s.p.2 - foot); s
}
