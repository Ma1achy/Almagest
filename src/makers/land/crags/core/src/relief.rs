// The mountain as a whole, 5 m and up: ridges, buttresses, gullies and benches, from what wears a mass of rock down.
// A map-scale solution made once on the CPU and kept: every place stands above the place its water and falling stone run to by
//     slope = least of ( steepest angle its rock can keep , angle that falling debris cuts for the ground it drains )
// Ridges, dendritic gullies and stepped cliffs follow; none of them is drawn. Rock that is weak along old faults gives the gullies their lines.
use crate::{m::*, noise::*, scene::par};
/// A bed-parallel stretch of rock: height of its foot along the bedding, tangent of the angle it can stand at, how well it resists debris.
#[derive(Clone, Copy, Debug)] pub struct Unit { pub z: f32, pub thick: f32, pub stand: f32, pub hold: f32, pub kind: u8 }
/// The way beds lie: strike direction by `to` (unit, level: down the dip), tangent of the dip, folds.
#[derive(Clone, Copy, Debug)] pub struct Lie { pub to: V, pub dip: f32, pub fold: f32, pub wave: f32, pub seed: u32 }
impl Lie {
    /// Height along the bedding at p: the bed that a point belongs to.
    pub fn up(&self, p: V) -> f32 {
        let s = p.dot(self.to); let mut z = p.2 + self.dip * s + 5.0 * gn(V(p.0 / 420.0, p.1 / 420.0, 0.5), self.seed + 1);
        if self.fold > 0.0 { // folds lean over: the axis plane is tilted, so height enters the phase
            let x = (s + 0.55 * p.2) / self.wave + 0.35 * gn(V(p.0 / (self.wave * 3.0), p.1 / (self.wave * 3.0), p.2 / (self.wave * 4.0)), self.seed + 2); let q = x * 6.2831853;
            z += self.fold * (q.sin() + 0.28 * (2.0 * q + 0.7).sin()) + 0.16 * self.fold * (q * 4.3 + 1.0 + 1.3 * gn(p * (1.0 / self.wave), self.seed + 3)).sin(); } z
    }
}
pub struct Relief { pub x0: f32, pub y0: f32, pub g: f32, pub w: usize, pub h: usize, /** height; cosine of the slope; ground drained, m2 */ pub z: Vec<f32>, pub cos: Vec<f32>, pub area: Vec<f32>, pub lo: f32, pub hi: f32, pub lie: Lie, pub unit: Vec<Unit>, /** highest and lowest ground within each of NR widths, side by side for each node */ reach: Vec<[[f32; 2]; NR]> }
const NR: usize = 11;
const WIDTH: [i32; NR] = [1, 2, 3, 4, 6, 9, 14, 22, 36, 60, 100];
/// Highest value within r nodes along rows, by doubling windows.
fn most(v: &[f32], w: usize, r: usize) -> Vec<f32> { let n = 2 * r + 1; par(v.len() / w, |j| { let mut a = v[j * w..(j + 1) * w].to_vec(); let mut l = 1; while l * 2 <= n { for i in 0..w { let b = a[(i + l).min(w - 1)]; if b > a[i] { a[i] = b; } } l *= 2; } (0..w).map(|i| { let i0 = i.max(r) - r; let mut m = a[i0]; if i >= r { let e = i0 + n - l; if e < w { m = m.max(a[e]); } else { for q in i0..w { m = m.max(v[j * w + q]); } } } else { for q in 0..(i + r + 1).min(w) { m = m.max(v[j * w + q]); } } m }).collect::<Vec<_>>() }).concat() }
fn turn(v: &[f32], w: usize) -> Vec<f32> { let h = v.len() / w; (0..w * h).map(|k| v[(k % h) * w + k / h]).collect() }
/// What a massif is made from: how far each place is inside its foot (m, below 0 outside), and the height of the ground there.
pub struct Plan<'a> { pub x: (f32, f32), pub y: (f32, f32), pub g: f32, pub inside: &'a (dyn Fn(f32, f32) -> f32 + Sync), pub base: f32, /** height of the old land surface the massif was cut from: no summit stands above it */ pub cap: &'a (dyn Fn(f32, f32) -> f32 + Sync), /** debris: slope kept by 1 m2 of drained ground */ pub cut: f32, pub seed: u32, pub lie: Lie, pub unit: Vec<Unit>, /** strikes of the faults that weaken the rock */ pub fault: [f32; 2], /** how much larger than a 500 m wall: spacing of faults and gullies goes with it */ pub size: f32 }
pub const NB: [(i32, i32); 16] = [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, 1), (-1, -1), (1, -1), (2, 1), (1, 2), (-1, 2), (-2, 1), (-2, -1), (-1, -2), (1, -2), (2, -1)];
pub fn find(unit: &[Unit], z: f32) -> &Unit { let i = unit.partition_point(|u| u.z <= z); &unit[i.max(1) - 1] }
/// Weakness of the rock on faults and shatter belts, 0..1.
pub fn weak(p: V, fault: [f32; 2], s: u32) -> f32 {
    let mut o = 0.0f32; for (k, a) in fault.iter().enumerate() { let (c, q) = (a.cos(), a.sin()); let (u, v) = (p.0 * c + p.1 * q, -p.0 * q + p.1 * c); // u runs along the fault
        for (l, amp) in [(260.0f32, 1.0f32), (95.0, 0.6)] { let n = gn(V(v / l + 0.35 * gn(V(u / 400.0, v / 400.0, 0.5), s + 7), u / (l * 6.0), k as f32 * 9.0), s + 11 + k as u32); o = o.max(amp * smooth(0.10, 0.0, n.abs())); } } o }
impl Relief {
    pub fn new(p: &Plan) -> Relief {
        let mut old: Option<(usize, usize, f32, Vec<f32>)> = None; let mut last = None;
        for (lv, n) in [(4.0f32, 40), (2.0, 24), (1.0, 14)] { let g = p.g * lv; let (w, h) = (((p.x.1 - p.x.0) / g) as usize + 3, ((p.y.1 - p.y.0) / g) as usize + 3); let s = p.seed;
            // points stand off the grid a little, so that no face lines up with it
            let at = |i: usize, j: usize| { let k = hash(i as i32, j as i32, lv as i32, s + 20); (p.x.0 + (i as f32 + 0.5 * (bit(k, 1) - 0.5)) * g, p.y.0 + (j as f32 + 0.5 * (bit(k, 2) - 0.5)) * g) };
            let node: Vec<(f32, f32, f32, f32, f32)> = par(h, |j| (0..w).map(|i| { let (x, y) = at(i, j); let edge = i < 2 || j < 2 || i + 2 >= w || j + 2 >= h; let d = if edge { -400.0 } else { (p.inside)(x, y) }; let k = 1.0 / p.size; let v = weak(V(x * k, y * k, 0.0), p.fault, s); let f = (0.30 * fbm(V(x * k / 160.0, y * k / 160.0, 0.5), 0.75, g * k / 160.0, s + 30) - 0.42 * v).exp(); (x, y, d, f, if d > 0.0 { (p.cap)(x, y) } else { 0.0 }) }).collect::<Vec<_>>()).concat();
            let mut z: Vec<f32> = match &old { None => node.iter().enumerate().map(|(i, q)| if q.2 <= 0.0 { p.base + (q.2 * 1.4).max(-300.0) } else { p.base + q.2.min(400.0) * 1.2 + 30.0 * bit(hash(i as i32, 0, 0, s), 1) }).collect(), Some((ow, oh, og, oz)) => node.iter().map(|q| { let (u, v) = (((q.0 - p.x.0) / og).max(0.0).min(*ow as f32 - 1.01), ((q.1 - p.y.0) / og).max(0.0).min(*oh as f32 - 1.01)); let (i, j) = (u as usize, v as usize); let (a, b) = (u - i as f32, v - j as f32); let f = |i: usize, j: usize| oz[j * ow + i]; if q.2 <= 0.0 { p.base + (q.2 * 1.4).max(-300.0) } else { (f(i, j) * (1.0 - a) + f(i + 1, j) * a) * (1.0 - b) + (f(i, j + 1) * (1.0 - a) + f(i + 1, j + 1) * a) * b } }).collect() };
            let mut area = vec![0f32; w * h]; let mut ord: Vec<u32> = (0..(w * h) as u32).filter(|i| node[*i as usize].2 > 0.0).collect();
            for it in 0..n {
                let z0 = &z; let nd = &node; let to: Vec<(u32, f32)> = par(h, |j| (0..w).map(|i| { let a = j * w + i; if nd[a].2 <= 0.0 { return (a as u32, 0.0); } let mut b = (a as u32, 0.0, 0.0f32); for (dx, dy) in NB { let c = ((j as i32 + dy) as usize) * w + (i as i32 + dx) as usize; if c >= w * h { continue; } let l = (nd[c].0 - nd[a].0).hypot(nd[c].1 - nd[a].1); let q = (z0[a] - z0[c]) / l; if q > b.2 { b = (c as u32, l, q); } } (b.0, b.1) }).collect::<Vec<_>>()).concat();
                ord.sort_unstable_by(|a, b| z[*a as usize].total_cmp(&z[*b as usize])); area.iter_mut().for_each(|a| *a = g * g);
                for &i in ord.iter().rev() { let t = to[i as usize].0; if t != i { area[t as usize] += area[i as usize]; } }
                let keep = if it + 4 > n { 0.0 } else { 0.35 }; for &i in &ord { let a = i as usize; let (t, l) = to[a]; if t == i { let (x, y) = (a % w, a / w); let mut m = f32::MAX; for (dx, dy) in &NB[..8] { m = m.min(z[((y as i32 + dy) as usize) * w + (x as i32 + dx) as usize]); } z[a] = z[a].max(m + 0.02 * g); continue; }
                    let q = &node[a]; let u = find(&p.unit, p.lie.up(V(q.0, q.1, z[a]))); let s = (u.stand * q.3).min(p.cut * u.hold * q.3 * area[a].powf(-0.25)); let v = (z[t as usize] + l * s).min(q.4.max(z[t as usize] + 0.05 * l)); z[a] = v + (z[a] - v) * keep; } }
            old = Some((w, h, g, z)); last = Some(area); }
        let (w, h, g, z) = old.unwrap(); let area = last.unwrap(); let q = |i: i32, j: i32| z[(j.max(0).min(h as i32 - 1) as usize) * w + i.max(0).min(w as i32 - 1) as usize];
        let cos = (0..w * h).map(|a| { let (i, j) = ((a % w) as i32, (a / w) as i32); let (gx, gy) = ((q(i + 1, j) - q(i - 1, j)) / (2.0 * g), (q(i, j + 1) - q(i, j - 1)) / (2.0 * g)); 1.0 / (1.0 + gx * gx + gy * gy).sqrt() }).collect(); let (lo, hi) = z.iter().fold((f32::MAX, f32::MIN), |a, b| (a.0.min(*b), a.1.max(*b)));
        let lo = lo.max(p.base); let neg: Vec<f32> = z.iter().map(|x| -x).collect(); let mut reach = vec![[[0f32; 2]; NR]; w * h]; for (k, r) in WIDTH.iter().enumerate() { for (q, v) in [&z, &neg].iter().enumerate() { let a = turn(&most(&turn(&most(v, w, *r as usize + 1), w), h, *r as usize + 1), h); for (o, x) in reach.iter_mut().zip(&a) { o[k][q] = *x; } } }
        Relief { reach, x0: p.x.0, y0: p.y.0, g, w, h, z, cos, area, lo, hi, lie: p.lie, unit: p.unit.clone() }
    }
    #[inline] pub fn cell(&self, x: f32, y: f32) -> (usize, f32, f32) { let u = ((x - self.x0) / self.g).max(0.0).min(self.w as f32 - 1.01); let v = ((y - self.y0) / self.g).max(0.0).min(self.h as f32 - 1.01); let (i, j) = (u as usize, v as usize); (j * self.w + i, u - i as f32, v - j as f32) }
    #[inline] fn lerp(&self, m: &[f32], c: (usize, f32, f32)) -> f32 { let (a, u, v) = c; (m[a] * (1.0 - u) + m[a + 1] * u) * (1.0 - v) + (m[a + self.w] * (1.0 - u) + m[a + self.w + 1] * u) * v }
    /// Height and cosine through a quadratic spline: no crease along the grid's lines, which showed as straight edges on smooth rock close to.
    #[inline] fn smooth(&self, x: f32, y: f32) -> (f32, f32) { let u = ((x - self.x0) / self.g).max(1.0).min(self.w as f32 - 2.01); let v = ((y - self.y0) / self.g).max(1.0).min(self.h as f32 - 2.01); let (i, j) = ((u + 0.5) as usize, (v + 0.5) as usize); let w = |f: f32| [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)]; let (a, b) = (w(u - i as f32), w(v - j as f32)); let (mut z, mut c) = (0.0, 0.0); for q in 0..3 { let n = (j + q - 1) * self.w + i - 1; for r in 0..3 { let k = a[r] * b[q]; z += k * self.z[n + r]; c += k * self.cos[n + r]; } } (z, c) }
    /// Any map on the massif's grid, through the same spline.
    #[inline] pub fn curve(&self, m: &[[f32; 3]], x: f32, y: f32) -> [f32; 3] { let u = ((x - self.x0) / self.g).max(1.0).min(self.w as f32 - 2.01); let v = ((y - self.y0) / self.g).max(1.0).min(self.h as f32 - 2.01); let (i, j) = ((u + 0.5) as usize, (v + 0.5) as usize); let w = |f: f32| [0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f)]; let (a, b) = (w(u - i as f32), w(v - j as f32)); let mut o = [0.0f32; 3]; for q in 0..3 { for r in 0..3 { let k = a[r] * b[q]; let e = &m[(j + q - 1) * self.w + i - 1 + r]; for c in 0..3 { o[c] += k * e[c]; } } } o }
    /// Heights smoothed over about `r` nodes: what snow and fallen stone even out.
    pub fn even(&self, r: usize) -> Vec<f32> { let (w, h) = (self.w, self.h); let mut z = self.z.clone(); for _ in 0..3 { for (dx, dy) in [(1usize, 0usize), (0, 1)] { let s = &z; z = par(h, |j| (0..w).map(|i| { let mut t = 0.0; let mut n = 0.0; for q in 0..=2 * r { let (x, y) = ((i + q * dx) as i32 - (r * dx) as i32, (j + q * dy) as i32 - (r * dy) as i32); if x >= 0 && y >= 0 && (x as usize) < w && (y as usize) < h { t += s[y as usize * w + x as usize]; n += 1.0; } } t / n }).collect::<Vec<_>>()).concat(); } } z }
    #[inline] pub fn height(&self, x: f32, y: f32) -> f32 { self.lerp(&self.z, self.cell(x, y)) }
    #[inline] pub fn drains(&self, x: f32, y: f32) -> f32 { let c = self.cell(x, y); self.lerp(&self.area, c) }
    /// No ground surface is nearer to p than this, m (within 1.42 of the true way on an even slope).
    #[inline] pub fn clear(&self, p: V) -> f32 { let i = (((p.0 - self.x0) / self.g + 0.5).max(0.0) as usize).min(self.w - 1); let j = (((p.1 - self.y0) / self.g + 0.5).max(0.0) as usize).min(self.h - 1); let n = j * self.w + i; let q = &self.reach[n]; let mut b = 0.0f32; let (k, z) = if p.2 > self.z[n] { (0, p.2) } else { (1, -p.2) }; for (r, m) in WIDTH.iter().zip(q) { let r = *r as f32 * self.g; let s = z - m[k]; b = b.max(r.min(s)); if s < r { break; } } b }
    /// About how far p lies inside the mass, m; below 0 in the open. Never changes faster than about 1.5 m a metre, also before a tall wall.
    #[inline] pub fn depth(&self, p: V) -> f32 { crate::mass::tally(3); let (z, k) = self.smooth(p.0, p.1); let m = (z - p.2) * k; if m.abs() < self.g { return m; } let d = 1.42 * self.clear(p) + 0.5 * self.g; if m > 0.0 { m.min(d.max(self.g)) } else { m.max(-d.max(self.g)) } }
    /// Way to the box that holds the mass.
    pub fn away(&self, p: V) -> f32 { let f = |x: f32, a: f32, b: f32| (a - x).max(x - b).max(0.0); let (dx, dy, dz) = (f(p.0, self.x0, self.x0 + self.g * (self.w - 1) as f32), f(p.1, self.y0, self.y0 + self.g * (self.h - 1) as f32), (p.2 - self.hi).max(0.0)); (dx * dx + dy * dy + dz * dz).sqrt() }
}
