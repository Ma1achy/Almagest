// Rock as a solid, below the massif: blocks of every size from 60 m to a pixel, bounded by joints, bedding, sheets, foliation or cooling cracks.
// One rule at every size. Space is cut into blocks of size L; a block stands or has fallen AS A WHOLE, by how deep its middle lies in the massif
// plus its own chance. All sizes are summed, each deciding a share `keep` of what the coarser ones left open:
//     solid(p) = depth(p) * rest + sum over sizes of [ keep_k * depth(middle of p's block) + luck_k ] - open cracks > 0
// So faces are joint planes, corners are true corners, a block that outlasts the one below it is a roof, and a joint that opened is a chimney.
// Sizes under two pixels leave their share to `rest`, whose mean is the same: nothing moves when finer sizes join.
use crate::{m::*, noise::*, relief::*};
/// What a rock is, as numbers. A new rock is a new row.
#[derive(Clone, Copy, Debug)] pub struct Rock {
    pub name: &'static str,
    /// shape of a block along: first joint set, second joint set, across the bedding (1 = as long as its size)
    pub shape: [f32; 3],
    /// share of breaks that follow the joint sets; the rest are irregular, many-sided
    pub order: f32,
    /// share of the open question each size decides: high = strong steps
    pub keep: f32,
    /// luck of a block, in its own size, at 10 m; and how it changes with size (0: like at all sizes; above 0: smoother when small)
    pub luck: f32, pub calm: f32,
    /// wear along joints: depth in block sizes, width in block sizes
    pub wear: f32, pub wide: f32,
    /// share of joints that stand open
    pub open: f32,
    /// waviness of the faces: metres at 1 m
    pub wavy: f32,
    /// how much soft beds are eaten back, m per m of bed
    pub eaten: f32,
    /// cooling columns: width, m (0: none)
    pub column: f32,
    /// joint set strikes, radians
    pub strike: [f32; 2],
    /// chips lost from the faces of blocks, depth in their own size
    pub chip: f32,
    /// largest block, m
    pub big: f32,
}
#[cfg(test)] thread_local! { /** many-sided cells, jointed blocks, smooth noises, looks at the massif */ pub static WORK: std::cell::Cell<[u64; 4]> = const { std::cell::Cell::new([0; 4]) }; }
#[inline(always)] pub fn tally(_i: usize) { #[cfg(test)] WORK.with(|w| { let mut v = w.get(); v[_i] += 1; w.set(v); }); }
/// Largest chip, m.
const CHIP: f32 = 4.2;
#[derive(Clone, Copy)] struct Level { l: f32, keep: f32, luck: f32, wear: f32, a: V, b: V, c: V, seed: u32, bound: f32 }
#[derive(Clone, Copy, Debug, Default)] pub struct Bed { pub id: u32, pub kind: u8, /** 0 soft .. 1 hard */ pub hard: f32, /** height in the bed 0..1, and its thickness, m */ pub up: f32, pub thick: f32 }
pub struct Mass { pub rel: Relief, pub rock: Rock, pub seed: u32, lv: Vec<Level>, reach: f32, whole: f32, /** thin beds: foot heights */ pub beds: Vec<f32>, warp: Vec<(f32, f32, u32)> }
/// Three smooth random numbers at once.
#[inline] pub fn vn(p: V, s: u32) -> V { tally(2); let (i, j, k) = (p.0.floor(), p.1.floor(), p.2.floor()); let q = |t: f32| t * t * (3.0 - 2.0 * t); let (u, v, w) = (q(p.0 - i), q(p.1 - j), q(p.2 - k)); let (i, j, k) = (i as i32, j as i32, k as i32); let mut o = V::default(); for c in 0..8 { let (a, b, d) = (c & 1, c >> 1 & 1, c >> 2); let h = hash(i + a, j + b, k + d, s); let g = (if a == 1 { u } else { 1.0 - u }) * (if b == 1 { v } else { 1.0 - v }) * (if d == 1 { w } else { 1.0 - w }); o += V((h & 1023) as f32, (h >> 10 & 1023) as f32, (h >> 20 & 1023) as f32) * g; } o * (2.0 / 1023.0) - V::all(1.0) }
/// A chance from -1 to 1 with rare large values, mean 0.
#[inline] fn luck(h: u32, k: u32) -> f32 { let x = bit(h, k) * 2.0 - 1.0; x * (0.35 + 0.65 * x * x) }
pub struct Row { pub n: i32, pub l: f32, pub r: f32, /** middle */ pub c: f32 }
#[inline] pub fn row(x: f32, jit: f32, s: u32) -> Row { let i = x.floor() as i32; let e = |k: i32| k as f32 + jit * (bit(hash(k, 13, 0, s), 1) - 0.5); let (mut a, mut b, mut n) = (e(i), e(i + 1), i); if x < a { b = a; a = e(i - 1); n = i - 1; } else if x > b { a = b; b = e(i + 2); n = i + 1; } Row { n, l: x - a, r: b - x, c: 0.5 * (a + b) } }
/// Many-sided cell: middle, way to the nearest face, name.
#[inline] fn poly(p: V, s: u32) -> (V, f32, u32) { tally(0); let (i, j, k) = (p.0.floor() as i32, p.1.floor() as i32, p.2.floor() as i32); let mut c = [(V::default(), 0u32); 27]; let mut b = (9.0f32, 0usize); let mut n = 0; for d in -1..=1 { for q in -1..=1 { for a in -1..=1 { let h = hash(i + a, j + q, k + d, s); let t = |b: u32| 0.05 + (0.9 / 1023.0) * (h >> b & 1023) as f32; let m = V((i + a) as f32 + t(0), (j + q) as f32 + t(10), (k + d) as f32 + t(20)); let r = m - p; let l = r.dot(r); if l < b.0 { b = (l, n); } c[n] = (m, h); n += 1; } } }
    let m = c[b.1].0; let mut e = 9.0f32; for (q, _) in c.iter() { let g = *q - m; let l = g.dot(g); if l < 1e-9 { continue; } let h = (*q + m) * 0.5 - p; e = e.min(h.dot(g) / l.sqrt()); } (m, e.max(0.0), c[b.1].1) }
/// Name of the grain at p.
#[inline] pub fn chip_name(p: V, s: u32) -> u32 { poly(p, s).2 }
/// Flat chips, each with its own tilt and set-back: broken stone. About -1..1.
#[inline] pub fn chips(p: V, s: u32) -> f32 { let (i, j, k) = (p.0.floor() as i32, p.1.floor() as i32, p.2.floor() as i32); let (mut b, mut o, mut g) = (9.0f32, V::default(), 0u32); for c in -1..=1 { for q in -1..=1 { for a in -1..=1 { let h = hash(i + a, j + q, k + c, s); let t = |b: u32| 0.05 + (0.9 / 1023.0) * (h >> b & 1023) as f32; let d = V(p.0 - (i + a) as f32 - t(0), p.1 - (j + q) as f32 - t(10), p.2 - (k + c) as f32 - t(20)); let l = d.dot(d); if l < b { b = l; o = d; g = h; } } } } (bit(g, 4) - 0.5) + 1.3 * 2.0 * (o.0 * (bit(g, 5) - 0.5) + o.1 * (bit(g, 6) - 0.5) + o.2 * (bit(g, 7) - 0.5)) }
/// The same in the plane, for columns.
#[inline] fn poly2(x: f32, y: f32, jit: f32, s: u32) -> (f32, f32, f32, u32) { let (e, h, dx, dy) = { let c = cell2(x, y, jit, s); (c.1, c.2, c.3, c.4) }; (x + dx, y + dy, e.max(0.0), h) }
#[derive(Clone, Copy, Default)] pub struct Ask { /** above 0: rock */ pub v: f32, /** no face nearer than this, m */ pub safe: f32 }
impl Mass {
    pub fn new(rel: Relief, rock: Rock, seed: u32) -> Mass {
        let (dx, dy) = (rel.lie.to.0, rel.lie.to.1); let nb = V(rel.lie.dip * dx, rel.lie.dip * dy, 1.0).unit(); let mut lv = vec![]; let mut l = rock.big; let mut rest = 1.0f32; let mut k = 0; let mut r = Rng::new(seed as u64, 5);
        while l > 0.002 { // frames of the sizes turn a little against each other, as real sets do; more where the joints are loose
            let t = (1.0 - rock.order) * 1.2 + 0.10; let turn = (r.u() - 0.5) * 2.0 * t; let a0 = rock.strike[0] + turn; let a1 = rock.strike[1] + turn + (r.u() - 0.5) * 0.25; let tip = V((r.u() - 0.5) * t, (r.u() - 0.5) * t, 1.0); let c = (nb * 1.0 + V(tip.0, tip.1, 0.0) * 0.5).unit(); let f = |a: f32, lean: f32| { let v = V(-a.sin(), a.cos(), lean); (v - c * v.dot(c) * 0.85).unit() };
            let a = f(a0, (r.u() - 0.5) * 0.35); let b = f(a1, (r.u() - 0.5) * 0.35); let keep = rest * rock.keep * (l.min(10.0) / 10.0).powf(rock.calm.max(0.0) * 1.5); rest -= keep; let q = l.min(10.0) / 10.0; lv.push(Level { l, keep, luck: rock.luck * l * if l < 10.0 { q.powf(rock.calm) } else { (l / 10.0).powf(-0.25) }, wear: rock.wear * l * q.powf(0.5 * rock.calm) * if l > 10.0 { 10.0 / l } else { 1.0 }, a, b, c, seed: seed.wrapping_mul(31) + 100 + k, bound: 0.0 }); l *= 0.44; k += 1; }
        let mut b = 0.14 * rock.column; for q in lv.iter_mut().rev() { q.bound = b; let long = rock.shape.iter().map(|s| s * s).sum::<f32>().sqrt().max(1.0); b += q.keep * q.l * 0.62 * (long * 1.3).max(1.45) + q.luck * if q.l > 20.0 { 1.0 } else { 2.0 } + 1.0 * q.wear + 0.10 * q.l * (rock.open > 0.0) as i32 as f32; }
        // thin beds, thickness lognormal
        let mut beds = vec![]; let (lo, hi) = (rel.lo - 900.0, rel.hi + 900.0); let mut z = lo; let mut i = 0; while z < hi { beds.push(z); let u = find(&rel.unit, z); let t = match u.kind { 0 => 3.4, 1 => 0.9, _ => 0.28 } * (0.8 * bell(hash(i, 3, 3, seed), 1)).exp(); z += t.max(0.08); i += 1; }
        let mut warp = vec![]; let mut l = 34.0f32; let mut k = 0; while l > 0.004 { warp.push((l, rock.wavy * l.powf(0.85), seed.wrapping_mul(17) + 900 + k)); l *= 0.40; k += 1; }
        Mass { whole: b, reach: b + rock.eaten * 2.0 + rock.chip * CHIP * 3.0, rel, rock, seed, lv, beds, warp }
    }
    pub fn bed(&self, p: V) -> Bed { self.bed_at(self.rel.lie.up(p)) }
    #[inline] fn bed_at(&self, y: f32) -> Bed { let i = self.beds.partition_point(|b| *b <= y).max(1) - 1; let z = self.beds[i]; let t = self.beds.get(i + 1).map_or(1.0, |n| n - z); let u = find(&self.rel.unit, z); let id = hash(i as i32, 7, 1, self.seed); let hard = sat(match u.kind { 0 => 0.95, 1 => 0.62, _ => 0.18 } + 0.32 * (bit(id, 1) - 0.5)); Bed { id, kind: u.kind, hard, up: sat((y - z) / t), thick: t } }
    /// p moved by the waviness of joints and beds: what makes faces rough.
    #[inline] fn bent(&self, p: V, fp: f32) -> V { let mut q = p; for (l, a, s) in &self.warp { let k = smooth(1.6, 4.0, l / fp); if k <= 0.0 { break; } q += vn(p * (1.0 / l), *s) * (a * k); } q }
    /// Columnar rock breaks between columns: every larger question is put for the whole column, so big faces are ribbed by its sides. Gives the column's axis at q's height and the way to its side.
    #[inline] fn column(&self, q: V) -> (V, f32, u32) { let w = self.rock.column; let up = V(self.rel.lie.dip * self.rel.lie.to.0, self.rel.lie.dip * self.rel.lie.to.1, 1.0).unit(); let (a, b) = basis(up); let h = q.dot(up); let f = self.flow(q, h); let lean = if f.n & 1 == 0 { 0.0 } else { 0.22 }; let (x, y) = (q.dot(a) / w + lean * h / w + f.n as f32 * 3.3, q.dot(b) / w + f.n as f32 * 1.7); let (cx, cy, e, n) = poly2(x, y, 0.62, self.seed + 72); (q + a * ((cx - x) * w) + b * ((cy - y) * w), (e * w).min(f.l.min(f.r) * 23.0), n) }
    /// One outpouring of lava, 23 m thick or so.
    #[inline] fn flow(&self, q: V, h: f32) -> Row { row(h / 23.0 + 0.25 * gn(V(q.0 / 160.0, q.1 / 160.0, 0.5), self.seed + 73), 0.5, self.seed + 71) }
    /// The block of one size that holds q: its middle, way to its nearest face, name, and how near an open joint.
    #[inline] fn block(&self, g: &Level, q: V, up: f32, broken: f32) -> (V, f32, u32, f32) {
        let r = &self.rock; let l = g.l;
        if r.column > 0.0 && l > r.column * 0.6 { // cooling columns stand across the flow, and what falls is always a bundle of whole columns; joints cut them at uneven heights
            let w = if l > r.column * 1.45 { l * 0.62 } else { r.column }; let up = V(self.rel.lie.dip * self.rel.lie.to.0, self.rel.lie.dip * self.rel.lie.to.1, 1.0).unit(); let (a, b) = basis(up); let h = q.dot(up); let f = self.flow(q, h); let lean = if f.n & 1 == 0 { 0.0 } else { 0.22 }; let (x, y) = (q.dot(a) / w + lean * h / w + f.n as f32 * 3.3, q.dot(b) / w + f.n as f32 * 1.7); let (cx, cy, e, n) = poly2(x, y, 0.62, g.seed + 72); let tall = (w * 2.2).max(2.0); let off = 19.0 * bit(n, 5); let t = row(h / tall + off, 0.9, n); let id = hash(t.n, f.n, 5, n); let e = (e * w).min(t.l.min(t.r) * tall).min(f.l.min(f.r) * 23.0); let m = q + a * ((cx - x) * w) + b * ((cy - y) * w) + up * ((t.c - h / tall - off) * tall); return (m, e, id, 0.0); }
        // joint-bounded or irregular, by patches of ground a few blocks wide
        let pick = vn(q * (0.23 / l), g.seed + 3).0 * 0.9 + 0.5;
        if pick < r.order - 0.42 * (broken - 0.8).max(0.0) { tally(1); let s = [r.shape[0] * l, r.shape[1] * l, r.shape[2] * l]; let z = row(up / s[2], 0.9, g.seed); let k1 = hash(z.n, 1, 1, g.seed); let mut s = s; s[0] *= 0.62 + 0.95 * bit(k1, 7).powi(2); let x = row(q.dot(g.a) / s[0] + 7.0 * bit(k1, 2), 0.85, k1); let k2 = hash(z.n, x.n, 2, g.seed); s[1] *= 0.62 + 0.95 * bit(k2, 7).powi(2); let y = row(q.dot(g.b) / s[1] + 9.0 * bit(k2, 3), 0.85, k2);
            let e = (z.l.min(z.r) * s[2]).min(x.l.min(x.r) * s[0]).min(y.l.min(y.r) * s[1]); let m = q + g.c * ((z.c - up / s[2]) * s[2]) + g.a * ((x.c - q.dot(g.a) / s[0] - 7.0 * bit(k1, 2)) * s[0]) + g.b * ((y.c - q.dot(g.b) / s[1] - 9.0 * bit(k2, 3)) * s[1]);
            let (b, d) = if x.l < x.r { (x.n, x.l) } else { (x.n + 1, x.r) }; let j = hash(b, z.n, 6, g.seed); let gap = if bit(j, 1) < r.open { let w = 0.004 + 0.05 * bit(j, 2).powi(2); sat(1.0 - d / (w * s[0]).max(1e-6)) } else { 0.0 }; return (m, e, hash(y.n, x.n, z.n, g.seed), gap); }
        let f = V(q.dot(g.a), q.dot(g.b), q.dot(g.c)); let sh = V(1.0, 1.0, r.shape[2].max(0.5)); let u = V(f.0 / l, f.1 / l, f.2 / (l * sh.2)); let (m, e, h) = poly(u, g.seed + 1); let d = m - u; (q + (g.a * d.0 + g.b * d.1) * l + g.c * (d.2 * l * sh.2), e * l * sh.2.min(1.0), h, 0.0)
    }
    /// How shattered the rock is here, 0.2 sound .. 2 crushed: joints come in swarms.
    pub fn broken(&self, p: V) -> f32 { (1.9 * vn(p * (1.0 / 120.0), self.seed + 77).0 + 1.0 * vn(p * (1.0 / 37.0), self.seed + 78).0 - 0.15).exp().min(2.0) }
    /// Is p rock, seen with blocks down to `fp` metres; and how far one may go with no face between.
    pub fn at(&self, p: V, fp: f32) -> Ask { self.at_near(p, fp, false) }
    /// `near`: the asker knows a face is close, so all chips are put in at once and the sum is made once.
    pub fn at_near(&self, p: V, fp: f32, near: bool) -> Ask {
        let far = self.rel.away(p); if far > 0.0 { return Ask { v: -far - 1.0, safe: far + 0.5 }; } let m0 = self.rel.depth(p); if m0.abs() > self.reach { let c = self.rel.clear(p); if c > self.reach { return Ask { v: m0, safe: c - self.reach + 0.5 }; } if m0.abs() > 1.5 * self.reach { return Ask { v: m0, safe: 0.25 * (m0.abs() - self.reach) }; } }
        let broken = self.broken(p); let mut q = self.bent(p, fp); let mut l = CHIP; let c = self.rock.chip * (0.45 + 0.55 * broken); let mut a = Ask::default(); let flat = self.rock.shape[2].max(0.35).min(1.0);
        // chips move a face by less than their own depth: far from every face the coarse answer stands, and finer ones are asked only near
        let all = 1.75 * 2.0 * c * l; for stage in if near { 3 } else { 0 }..4 { if near { a.safe = -1.0; } else { a = self.stand(q, m0, broken, fp); } let left = 1.75 * 2.0 * c * l; if a.safe > left { a.safe -= left; return a; } let to = [1.3f32, 0.17, 0.02, 0.0][stage]; if l < 1.1 * fp || l < 0.0025 { break; }
            while l > to && l > 1.1 * fp && l > 0.0025 { let k = smooth(1.1, 2.4, l / fp); let (_, _, h) = poly(V(p.0 / l, p.1 / l, p.2 / (l * flat)), self.seed + 610 + (l * 1000.0) as u32); let t = |b: u32| (h >> b & 1023) as f32 * (2.0 / 1023.0) - 1.0; let x = bit(h, 3); q += V(t(0), t(10), t(20)) * (c * l * k * (0.12 + 0.88 * x * x * x)); l *= 0.47; } }
        if near { a = self.stand(q, m0, broken, fp); a.safe = (a.safe - all).max(0.0); return a; }
        a.safe = 0.0; a
    }
    /// The sum over blocks, for a place already moved by chips and waves.
    fn stand(&self, q: V, m0: f32, broken: f32, fp: f32) -> Ask {
        let step = (broken * 0.75).min(1.0).powf(1.0 + 1.5 * self.rock.calm.max(0.0)); let up = self.rel.lie.up(q); let mut v = 0.0f32; let mut rest = 1.0f32; let mut face = [(0f32, 0f32); 32]; let mut nf = 0; /* faces near by: way to each, and the most that crossing it can change */ let mut qc = q; let mut before = self.whole; if self.rock.column > 0.0 { let k = smooth(1.2, 2.4, self.rock.column / fp); if k > 0.0 { let (c, e, _) = self.column(q); qc = q + (c - q) * k; face[nf] = (e, before); nf += 1; let x = 1.0 - e / (0.09 * self.rock.column); if x > 0.0 { v -= k * 0.14 * self.rock.column * x; } } }
        if self.rock.eaten > 0.0 { let b = self.bed_at(up); let k = smooth(1.2, 3.0, b.thick / fp); v -= self.rock.eaten * (b.thick.min(3.0) * (0.55 - b.hard)) * k; let e = b.up.min(1.0 - b.up) * b.thick; face[nf] = (e, 2.0 * self.rock.eaten); nf += 1; v -= 0.10 * self.rock.eaten * b.thick.min(1.0) * k * (1.0 - e / (0.06 + 0.10 * b.thick)).max(0.0); }
        for g in &self.lv { let k = smooth(1.0, 2.2, g.l / fp); if k <= 0.0 { break; } let (m, e, h, gap) = self.block(g, if g.l > self.rock.column * 1.45 { qc } else { q }, up, broken); let keep = g.keep * k * if g.l > 20.0 { 1.0 } else { step }; rest -= keep; let soft = if g.l > 20.0 { 1.0 } else { broken };
            v += keep * self.rel.depth(m) + soft * k * g.luck * luck(h, 1); let x = 1.0 - e / (self.rock.wide * g.l); if x > 0.0 { v -= k * g.wear * x * x; } if gap > 0.0 { v -= k * 0.10 * g.l * gap; } face[nf] = (e, before); nf += 1; before = g.bound;
            // a block stands or falls whole: smaller ones may only gnaw near its faces
            let sum = v + rest * m0; v += k * 0.75 * e.min(0.4 * g.l) * if sum > 0.0 { 1.0 } else { -1.0 }; let all = v + rest * m0; if all.abs() > g.bound * 1.05 { let m = all.abs(); let mut safe = (m - g.bound) * 0.55; for (e, c) in &face[..nf] { safe = safe.min((0.72 * e).max(0.4 * (m - 2.0 * c))); } return Ask { v: all, safe: safe.max(0.0) }; } }
        let all = v + rest * m0; let m = all.abs(); let mut safe = m * 0.5; for (e, c) in &face[..nf] { safe = safe.min((0.7 * e).max(0.4 * (m - 2.0 * c))); } Ask { v: all, safe }
    }
    /// The block of size nearest `l` that holds p: for scars, stains and tones that belong to whole blocks.
    pub fn name(&self, p: V, l: f32, fp: f32) -> (u32, f32) { let g = self.lv.iter().min_by(|a, b| (a.l / l).ln().abs().total_cmp(&(b.l / l).ln().abs())).unwrap(); let q = self.bent(p, fp); let q = if self.rock.column > 0.0 && l > self.rock.column { self.column(q).0 } else { q }; let (_, e, h, _) = self.block(g, q, self.rel.lie.up(q), self.broken(p)); (h, e) }
    /// Layers of blocks read for a point at this footprint, and noises.
    pub fn work(&self, fp: f32) -> (usize, usize) { (self.lv.iter().filter(|g| g.l > 2.0 * fp).count(), self.warp.iter().filter(|g| g.0 > 1.6 * fp).count()) }
}
/// The rocks. Numbers from the document's table of measured blocks, beds and joints, marked there as read, second hand or ours.
pub const LIMESTONE: Rock = Rock { name: "limestone", shape: [1.1, 0.9, 0.8], order: 0.42, keep: 0.36, luck: 0.19, calm: -0.12, wear: 0.035, wide: 0.055, open: 0.25, wavy: 0.060, eaten: 0.18, column: 0.0, strike: [0.45, 1.95], chip: 0.13, big: 34.0 };
/// Limestone in even beds with marl between: more of its breaks follow bed and joint.
pub const BEDDED: Rock = Rock { name: "bedded limestone", shape: [1.3, 0.9, 0.55], order: 0.80, keep: 0.40, luck: 0.16, calm: 0.0, wear: 0.030, wide: 0.06, open: 0.25, wavy: 0.050, eaten: 0.45, column: 0.0, strike: [0.45, 1.95], chip: 0.12, big: 30.0 };
pub const GRANITE: Rock = Rock { name: "granite", shape: [1.5, 0.9, 1.9], order: 0.70, keep: 0.20, luck: 0.21, calm: 0.45, wear: 0.07, wide: 0.16, open: 0.30, wavy: 0.042, eaten: 0.0, column: 0.0, strike: [0.30, 1.75], chip: 0.075, big: 60.0 };
pub const SANDSTONE: Rock = Rock { name: "sandstone", shape: [1.5, 1.1, 0.62], order: 0.90, keep: 0.50, luck: 0.15, calm: 0.30, wear: 0.06, wide: 0.16, open: 0.28, wavy: 0.034, eaten: 0.75, column: 0.0, strike: [0.70, 2.25], chip: 0.075, big: 44.0 };
pub const SCHIST: Rock = Rock { name: "schist", shape: [1.7, 1.1, 0.24], order: 0.86, keep: 0.46, luck: 0.17, calm: 0.05, wear: 0.03, wide: 0.10, open: 0.15, wavy: 0.050, eaten: 0.22, column: 0.0, strike: [0.20, 1.60], chip: 0.14, big: 46.0 };
pub const BASALT: Rock = Rock { name: "basalt", shape: [1.0, 1.0, 0.8], order: 0.35, keep: 0.42, luck: 0.18, calm: 0.15, wear: 0.05, wide: 0.10, open: 0.10, wavy: 0.022, eaten: 0.0, column: 2.0, strike: [0.45, 1.95], chip: 0.08, big: 48.0 };
