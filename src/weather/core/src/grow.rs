//! Clouds grown from their cause. A cumulus is a chain of thermals: warm bubbles that leave the ground one after another, widen as they mix
//! (radius grows by about 0.15 of the height gained: ABSTRACT, Morrison et al. 2023), roll outward at the top like smoke rings, throw smaller
//! lobes at every size, and dry out from the edge when they stop. A cloud is therefore a list of puffs that depends only on its seed and age.
//!
//! The puffs are written into a block of voxels near the eye: how deep inside a cloud a point lies, km (negative: how far outside at least, so
//! that rays may leap), and how dry its edge is. Lobes finer than a voxel come from the billow block. (Idea of a hierarchy of blobs: Bouthors
//! & Neyret 2004; voxels with detail added on reading: Schneider 2023, both ABSTRACT.) Shapes and rates are OURS, set to measured sizes.
use crate::{m::*, noise::*, weather::{add, dot, frame, unit, V}};
#[derive(Clone, Copy, Debug)] pub struct Seed { pub d: V, pub base: f32, /** half width and height above base, km */ pub rad: f32, pub top: f32, /** 0 born, 1 gone */ pub life: f32, /** lean, km sideways a km up, east and north */ pub lean: [f32; 2], /** wind near the ground, unit */ pub wind: [f32; 2], pub id: u32, /** storms: how far upwind their ice gets, km */ pub stop: f32, /** 0 cumulus, 1 thunderstorm */ pub kind: u8, /** lobes round the foot of a heap */ pub feet: Feet }
/// Lobes round the foot of a heap: how many, how far out, the least size, how much it varies; in half widths. It is part of what a world's weather is made by.
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Feet { pub n: u32, pub out: f32, pub least: f32, pub vary: f32 }
/// Of planet-clouds-4, whose climate makes the first Earth; of whole-weather c5066c406.
pub const FIRST: Feet = Feet { n: 11, out: 0.92, least: 0.20, vary: 0.26 };
pub const WHOLE: Feet = Feet { n: 18, out: 1.02, least: 0.24, vary: 0.24 };
#[derive(Clone, Copy)] pub struct Puff { pub p: [f32; 3], pub r: f32, /** height over width */ pub q: f32, pub dry: f32, pub base: f32 }
#[inline] fn h01(h: u32, i: u32, k: i32) -> f32 { (hash(h as i32, i as i32, k, 0x71) & 0xffff) as f32 / 65535.0 }

/// The thermals of one cloud, in km about its own foot. `x, y` are east and north, z is height above the sea.
pub fn thermals(s: &Seed, out: &mut Vec<Puff>) {
    let big = s.kind == 1; let n = if big { 34 } else { (5.0 + 5.0 * (s.rad / 0.5).min(2.2)) as u32 }; let h = s.id; let r1 = s.rad; let t = s.life; let rise = if big { 0.16 } else { 0.20 };
    let lean = |z: f32| -> [f32; 2] { let k = z * (0.35 + 0.65 * z / s.top.max(0.1)); [s.lean[0] * k, s.lean[1] * k] };
    // the foot: wide, low, always there while the cloud is fed
    let fed = smooth(0.0, 0.16, t) * smooth(1.0, 0.68, t); let f = s.feet; let m = if big { 30 } else { f.n }; for i in 0..m { let a = 6.2832 * h01(h, i, 1); let l = r1 * if big { 0.92 } else { f.out } * h01(h, i, 2).sqrt(); let r = r1 * if big { 0.12 + 0.20 * h01(h, i, 3) } else { f.least + f.vary * h01(h, i, 3) } * (1.25 - 0.55 * l / r1) * fed.max(0.02).powf(0.5); if fed > 0.0 { out.push(Puff { p: [l * a.cos(), l * a.sin(), s.base + r * 0.25], r, q: if big { 0.9 } else { 0.75 }, dry: smooth(0.6, 1.0, t), base: s.base }); } }
    for i in 0..n { let born = (i as f32 + 0.8 * h01(h, i, 4)) / n as f32 * 0.80 - 0.05; let age = t - born; if age <= 0.0 { continue }
        // the tallest come in the middle of the life; the first ones wet the air for those that follow
        let env = (std::f32::consts::PI * (0.12 + 0.88 * (born + 0.05) / 0.85).min(1.0)).sin().max(0.0).powf(0.6); let lid = s.top * (0.45 + 0.55 * h01(h, i, 5).powf(0.7)) * (0.35 + 0.65 * env); let climb = 1.0 - (-(age / rise)).exp(); let z = lid * climb;
        let a = 6.2832 * h01(h, i, 6); let l = r1 * 0.62 * h01(h, i, 7).sqrt() * (1.0 - 0.5 * lid / s.top); let r0 = r1 * (0.22 + 0.20 * h01(h, i, 8)); let wide = |z: f32| (r0 + 0.15 * z).min(if big { r1 * 0.75 } else { r1 * 0.9 });
        // it stops, mixes with dry air and is eaten from the rim
        let old = smooth(1.6 * rise, 3.6 * rise, age).max(smooth(0.80, 1.0, t)); let left = 1.0 - 0.85 * old; let grown = smooth(0.0, 0.05, age);
        // the head, broad and a little flat; under it the stem it leaves behind, wandering, thinner lower down
        let mut zz = z; let mut first = true; let step = 0.62; while zz > 0.0 { let r = wide(zz) * left * grown * if first { 1.0 } else { 0.62 + 0.20 * h01(h ^ i, (zz * 7.0) as u32, 9) }; let w = 0.20 * r0; let k = zz / r1.max(0.05) * 1.3; let o = lean(zz); let e = lean(zz); let _ = e;
            let head = zz >= z * 0.999; let zc = s.base + (zz - r * 0.55).max(0.25 * r); if zc - s.base < s.top { out.push(Puff { p: [l * a.cos() + o[0] + w * noise([k as f64, i as f64 * 3.7, 0.5], h) , l * a.sin() + o[1] + w * noise([k as f64, i as f64 * 3.7, 9.5], h), zc], r, q: if head { 0.86 } else { 1.0 }, dry: old.max(if first { 0.0 } else { 0.25 }), base: s.base }); }
            zz -= (step * r / left.max(0.4)).max(0.06 * s.top); first = false; } }
    if big { for p in out.iter_mut() { if p.p[2] + p.r > s.base + s.top * 1.02 { p.p[2] = s.base + s.top * 1.02 - p.r } } }
}
/// Lobes on a puff: born at its crown, carried outward and down round the ring, swelling and shrinking on the way. Fewer large, many small.
fn lobes(p: &Puff, id: u32, clock: f32, out: &mut Vec<Puff>) { let n = 32; for i in 0..n { let a = 2.39996 * i as f32 + 0.9 * h01(id, i, 21) + (id & 63) as f32; let ph = (h01(id, i, 22) + clock).fract(); let c = 1.0 - 1.45 * ph; let s = (1.0 - c * c).max(0.0).sqrt(); let grow = (std::f32::consts::PI * ph.clamp(0.0, 1.0)).sin().powf(0.45); let r = p.r * (0.17 + 0.27 * h01(id, i, 23).powf(2.0)) * grow; let l = p.r * (0.97 - 0.14 * h01(id, i, 24)); let z = p.p[2] + l * c * p.q; if r < 0.004 { continue } out.push(Puff { p: [p.p[0] + l * s * a.cos(), p.p[1] + l * s * a.sin(), z], r, q: 1.0, dry: p.dry, base: p.base }); } }

/// A shelf of cloud where cold outflow lifts the warm air ahead of the storm, in tiers, and a lowered wall under the updraught.
fn skirts(s: &Seed, out: &mut Vec<Puff>) { let l = (s.lean[0] * s.lean[0] + s.lean[1] * s.lean[1]).sqrt(); let (ux, uy) = if l > 0.02 { (s.lean[0] / l, s.lean[1] / l) } else { (1.0, 0.0) }; let r = s.rad;
    for tier in 0..3 { let rt = r * (1.42 - 0.13 * tier as f32); let n = 46; for i in 0..n { let a = (i as f32 / (n - 1) as f32 - 0.5) * 2.3; let wob = 1.0 + 0.10 * noise([a as f64 * 1.7, 0.3, tier as f64], s.id); let (c, sn) = (a.cos() * rt * wob, a.sin() * rt * wob * 1.15); let end = smooth(1.15, 0.75, a.abs()); let w = 0.05 * r * (0.8 + 0.5 * h01(s.id, i, 31 + tier)); out.push(Puff { p: [ux * c - uy * sn, uy * c + ux * sn, 0.48 * s.base + (0.22 + 0.24 * tier as f32) * s.base + 0.10 * noise([a as f64 * 3.0, 7.0, tier as f64], s.id)], r: (w * 1.7 + 0.22) * end, q: 0.42, dry: 0.10, base: 0.40 * s.base }); } }
    for i in 0..14 { let a = 6.2832 * h01(s.id, i, 41); let d = 0.17 * r * h01(s.id, i, 42).sqrt(); out.push(Puff { p: [-ux * 0.42 * r + uy * 0.30 * r + d * a.cos(), -uy * 0.42 * r - ux * 0.30 * r + d * a.sin(), s.base - 0.10 - 0.25 * h01(s.id, i, 43)], r: 0.34 + 0.30 * h01(s.id, i, 44), q: 0.8, dry: 0.35, base: 0.50 * s.base }); } }

/// The ice where it pushes against the wind: air still rising as it spreads, so its edge is a row of knuckles, thick and firm, one behind another.
fn collar(s: &Seed, out: &mut Vec<Puff>) { let [ux, uy] = s.wind; let zt = s.base + s.top; let l = |z: f32| { let k = z * (0.35 + 0.65 * z / s.top.max(0.1)); [s.lean[0] * k, s.lean[1] * k] }; let o = l(s.top * 0.8); for i in 0..64u32 { let far = (0.25 + 0.75 * h01(s.id, i, 51)).sqrt(); let a = std::f32::consts::PI + (h01(s.id, i, 52) - 0.5) * 3.9; let q = (std::f32::consts::PI - a).abs().max(0.02); let rim = (s.stop * q / q.sin().max(0.12)).min(1.7 * s.stop); let d = rim * far * 0.97; let r = (0.17 * s.stop * (0.55 + 0.75 * h01(s.id, i, 53))) * (1.15 - 0.45 * far); let (x, y) = (d * a.cos(), d * a.sin());
        // the sheet thins outward: its underside climbs
        let z = zt - 0.75 - (0.1 + 1.6 * h01(s.id, i, 54)) * (1.0 - 0.75 * far) - 0.25 * far; out.push(Puff { p: [ux * x + uy * y + o[0] * 0.6, uy * x - ux * y + o[1] * 0.6, z], r, q: 0.62, dry: 0.30 + 0.35 * far, base: s.base }); } }

/// A block of voxels standing on the round planet: equal distances about `c`.
pub struct Vox { pub c: V, e: V, n: V, pub r: f64, pub half: f64, pub nx: usize, pub nz: usize, pub cell: f64, /** depth km, dryness, base km */ d: Vec<[f32; 2]>, foot: Vec<f32>, pub puffs: usize }
const FAR: f32 = 0.7;
impl Vox {
    pub fn build(c: V, r: f64, half: f64, nx: usize, top: f64, clouds: &[Seed], clock: f64) -> Vox {
        let (e, n) = frame(c); let cell = 2.0 * half / nx as f64; let nz = (top / cell).ceil() as usize + 1; let far = FAR.max(4.0 * cell as f32); let mut v = Vox { c, e, n, r, half, nx, nz, cell, d: vec![[-far, 0.0]; nx * nx * nz], foot: vec![1.0; nx * nx], puffs: 0 };
        let lists: Vec<std::sync::Mutex<Vec<Puff>>> = clouds.iter().map(|_| std::sync::Mutex::new(vec![])).collect();
        par(clouds.len(), |i| { let s = &clouds[i]; let mut a = vec![]; thermals(s, &mut a); if s.kind == 1 { skirts(s, &mut a); collar(s, &mut a) } let (x, y) = v.xy(s.d); let big = s.kind == 1; for q in a.iter_mut() { q.p[0] += x; q.p[1] += y; }
            // three generations of lobes, down to the size of a voxel
            let mut from = 0; let mut all = a; let turn = if big { 2.4 } else { 7.0 }; for g in 0..3 { let to = all.len(); let mut more = vec![]; for j in from..to { let q = all[j]; if q.r > 2.4 * cell as f32 && q.dry < 0.9 && q.q > 0.5 { lobes(&q, hash(j as i32, s.id as i32, g, 5), (clock * turn * (1.0 + g as f64)).fract() as f32, &mut more); } } if more.len() > 400_000 { break } from = to; all.extend(more); } *lists[i].lock().unwrap() = all; });
        let puffs: Vec<Puff> = lists.into_iter().flat_map(|l| l.into_inner().unwrap()).collect(); v.puffs = puffs.len();
        // each layer of voxels gathers the puffs that touch it, in their own order: the same bits for any number of threads
        let mut by: Vec<Vec<u32>> = vec![vec![]; nz]; for (i, q) in puffs.iter().enumerate() { let m = q.r * q.q + far * 0.6; let (a, b) = (((q.p[2] - m) / cell as f32).floor().max(0.0) as usize, ((q.p[2] + m) / cell as f32).ceil().max(0.0) as usize); for k in a..=b.min(nz - 1) { by[k].push(i as u32); } }
        let out = P(v.d.as_mut_ptr() as *mut f32); let cf = cell as f32; let h = half as f32; let by = &by; let puffs = &puffs;
        par(nz, |k| { let s = out.slice(k * nx * nx * 2, nx * nx * 2); let z = k as f32 * cf; for &i in &by[k] { let mut q = puffs[i as usize]; /* a puff finer than a voxel would be a smear: it shrinks to nothing first */ q.r *= smooth(0.7, 2.0, q.r / cf); if q.r < 0.1 * cf { continue } let q = &q; let m = q.r + (far * 0.6).min(q.r * 0.8 + 3.0 * cf); let dz = (z - q.p[2]) / q.q; let g = |x: f32| (x + h) / cf - 0.5; let (a, b) = (g(q.p[0] - m).ceil().max(0.0) as usize, g(q.p[0] + m).floor()); let (a2, b2) = (g(q.p[1] - m).ceil().max(0.0) as usize, g(q.p[1] + m).floor()); if b < 0.0 || b2 < 0.0 { continue } let k_ = (0.07 * q.r).max(0.25 * cf);
            for j in a2..=(b2 as usize).min(nx - 1) { let y = (j as f32 + 0.5) * cf - h - q.p[1]; for i in a..=(b as usize).min(nx - 1) { let x = (i as f32 + 0.5) * cf - h - q.p[0]; let l = (x * x + y * y + dz * dz).sqrt(); if l > m { continue } let f = ((q.r - l) * if l > 0.0 { (q.q + (1.0 - q.q) * ((x * x + y * y).sqrt() / l)).min(1.0) } else { 1.0 }).min(z - q.base); let o = (j * nx + i) * 2; let w = s[o]; // smooth union: creases between lobes, not cuts
                let t = (0.5 + 0.5 * (f - w) / k_).clamp(0.0, 1.0); s[o] = w + (f - w) * t + k_ * t * (1.0 - t); s[o + 1] += (q.dry - s[o + 1]) * t; } } } });
        v.clear(); let fo = P(v.foot.as_mut_ptr()); { let f = fo.slice(0, nx * nx); for q in puffs { let g = |x: f32| ((x + h) / cf - 0.5).round().clamp(0.0, nx as f32 - 1.0) as usize; let (i, j, w) = (g(q.p[0]), g(q.p[1]), (q.r / cf) as usize + 1); if q.p[2] - q.r * q.q > q.base + 0.3 { continue } for b in j.saturating_sub(w)..(j + w + 1).min(nx) { for a in i.saturating_sub(w)..(i + w + 1).min(nx) { let o = b * nx + a; if f[o] == 1.0 || q.base < f[o] { f[o] = q.base } } } } }
        v
    }
    /// Puffs know the way to themselves only close by. Two sweeps over the block (a chamfer distance, which errs by up to a tenth, taken off)
    /// give every clear voxel its way to the nearest cloud, up to 4 km: rays then cross open air in a few steps.
    fn clear(&mut self) { let (n, m) = (self.nx as i64, self.nz as i64); let c = self.cell as f32; let near = -2.0 * c; let d = &mut self.d; for v in d.iter_mut() { if v[0] < near { v[0] = -99.0 } } let nb: Vec<(i64, f32)> = (0..13).map(|q| { let q = q as i64; let (x, y, z) = (q % 3 - 1, q / 3 % 3 - 1, q / 9 - 1); (z * n * n + y * n + x, ((x * x + y * y + z * z) as f32).sqrt() * c) }).collect();
        for back in [false, true] { for k0 in 0..m { let k = if back { m - 1 - k0 } else { k0 }; for j0 in 0..n { let j = if back { n - 1 - j0 } else { j0 }; for i0 in 0..n { let i = if back { n - 1 - i0 } else { i0 }; let o = (k * n + j) * n + i; let me = d[o as usize][0]; if me >= near { continue } let edge = i == 0 || j == 0 || k == 0 || i == n - 1 || j == n - 1 || k == m - 1; let mut b = me; for (q, (s, l)) in nb.iter().enumerate() { if edge { let q = q as i64; let g = if back { -1 } else { 1 }; let (x, y, z) = (i + g * (q % 3 - 1), j + g * (q / 3 % 3 - 1), k + g * (q / 9 - 1)); if x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= m { continue } } b = b.max(d[(o + if back { -s } else { *s }) as usize][0] - l); } d[o as usize][0] = b; } } } }
        for v in d.iter_mut() { if v[0] < near { v[0] = (0.90 * v[0]).max(-4.0).min(near) } } }
    /// Levels k0 to k1, two numbers a cell; and the foot under each column: for the chip.
    pub fn cells(&self, k0: usize, k1: usize) -> &[[f32; 2]] { &self.d[k0 * self.nx * self.nx..k1 * self.nx * self.nx] }
    pub fn feet(&self) -> &[f32] { &self.foot }
    /// A block without its cells: the puffs that `build` joins, in its order, and the foot under each column. stock.rs pours bricks from them; its test holds them against `build`.
    pub fn stand(c: V, r: f64, half: f64, nx: usize, top: f64, clouds: &[Seed], clock: f64) -> (Vox, Vec<Puff>) { let (e, n) = frame(c); let cell = 2.0 * half / nx as f64; let nz = (top / cell).ceil() as usize + 1; let mut v = Vox { c, e, n, r, half, nx, nz, cell, d: vec![], foot: vec![], puffs: 0 }; let puffs = v.puffs_of(clouds, clock); v.puffs = puffs.len(); v.foot = v.feet_of(&puffs); (v, puffs) }
    /// Every puff of these clouds, in the order in which they are joined; east and north of the block's middle.
    fn puffs_of(&self, clouds: &[Seed], clock: f64) -> Vec<Puff> { let cell = self.cell;
        let lists: Vec<std::sync::Mutex<Vec<Puff>>> = clouds.iter().map(|_| std::sync::Mutex::new(vec![])).collect();
        par(clouds.len(), |i| { let s = &clouds[i]; let mut a = vec![]; thermals(s, &mut a); if s.kind == 1 { skirts(s, &mut a); collar(s, &mut a) } let (x, y) = self.xy(s.d); let big = s.kind == 1; for q in a.iter_mut() { q.p[0] += x; q.p[1] += y; }
            // three generations of lobes, down to the size of a voxel
            let mut from = 0; let mut all = a; let turn = if big { 2.4 } else { 7.0 }; for g in 0..3 { let to = all.len(); let mut more = vec![]; for j in from..to { let q = all[j]; if q.r > 2.4 * cell as f32 && q.dry < 0.9 && q.q > 0.5 { lobes(&q, hash(j as i32, s.id as i32, g, 5), (clock * turn * (1.0 + g as f64)).fract() as f32, &mut more); } } if more.len() > 400_000 { break } from = to; all.extend(more); } *lists[i].lock().unwrap() = all; });
        lists.into_iter().flat_map(|l| l.into_inner().unwrap()).collect() }
    /// The foot under each column.
    fn feet_of(&self, puffs: &[Puff]) -> Vec<f32> { let (nx, h, cf) = (self.nx, self.half as f32, self.cell as f32); let mut f = vec![1.0f32; nx * nx]; for q in puffs { let g = |x: f32| ((x + h) / cf - 0.5).round().clamp(0.0, nx as f32 - 1.0) as usize; let (i, j, w) = (g(q.p[0]), g(q.p[1]), (q.r / cf) as usize + 1); if q.p[2] - q.r * q.q > q.base + 0.3 { continue } for b in j.saturating_sub(w)..(j + w + 1).min(nx) { for a in i.saturating_sub(w)..(i + w + 1).min(nx) { let o = b * nx + a; if f[o] == 1.0 || q.base < f[o] { f[o] = q.base } } } } f }
    fn xy(&self, d: V) -> (f32, f32) { let (x, y, z) = (dot(d, self.e), dot(d, self.n), dot(d, self.c)); let s = (x * x + y * y).sqrt(); let k = if s < 1e-9 { self.r } else { s.atan2(z) / s * self.r }; ((x * k) as f32, (y * k) as f32) }
    /// Depth inside, dryness, height of the base. None outside the block.
    #[inline] pub fn read(&self, p: V) -> Option<(f32, f32, f32)> { let rr = dot(p, p).sqrt(); let d = sc(p, 1.0 / rr); if dot(d, self.c) < 0.99 { return None } let (x, y) = self.xy(d); let c = self.cell; let (u, v, w) = ((x as f64 + self.half) / c - 0.5, (y as f64 + self.half) / c - 0.5, (rr - self.r) / c); let (n, m) = (self.nx, self.nz); if u < 0.0 || v < 0.0 || w < 0.0 || u >= n as f64 - 1.001 || v >= n as f64 - 1.001 || w >= m as f64 - 1.001 { return None }
        let (i, j, k) = (u as usize, v as usize, w as usize); let (a, b, t) = ((u - i as f64) as f32, (v - j as f64) as f32, (w - k as f64) as f32); let o = (k * n + j) * n + i; let g = &self.d; let mut r = [0f32; 2]; for q in 0..2 { let l = |o: usize| (g[o][q] * (1.0 - a) + g[o + 1][q] * a) * (1.0 - b) + (g[o + n][q] * (1.0 - a) + g[o + n + 1][q] * a) * b; r[q] = l(o) * (1.0 - t) + l(o + n * n) * t; } Some((r[0], r[1], self.foot[j * n + i])) }
    /// Way to the nearest cloud at least, km; 0 near or in one.
    #[inline] pub fn way(&self, p: V) -> f64 { let room = 0.75 * self.cell + 0.05; match self.read(p) { Some((s, _, _)) => (-s as f64 - room).max(0.0), None => { let rr = dot(p, p).sqrt(); let z = rr - self.r; let over = z - (self.nz as f64 - 1.0) * self.cell; if dot(p, self.c) < 0.9 * rr { return 50.0 } let (x, y) = self.xy(sc(p, 1.0 / rr)); let out = (x.abs().max(y.abs())) as f64 - self.half + self.cell; over.max(out).max(0.02) } } }
    /// Extinction 1/km at p and the way that is surely clear, km.
    #[inline] pub fn ext(&self, p: V, foot: f64, flow: V) -> Option<(f32, f32)> { let (s, dry, base) = self.read(p)?; let c = self.cell as f32; let room = 0.75 * c + 0.05; if s < -room { return Some((0.0, -s - room)) }
        // lobes finer than a voxel, riding on the wind and rising through the cloud
        let blk = Block::get(); let rr = dot(p, p).sqrt(); let z = (rr - self.r) as f32; let hz = z - base; let q = add(p, flow, -1.0); let mut l = 3.4 * self.cell; let mut t = 0f32; let mut lost = 0f32; let calm = smooth(0.0, 0.25, hz); let mut fray = 0f32; let ice = smooth(8.0, 11.0, z); let dry = dry.max(0.55 * ice);
        for o in 0..7 { let k = ((l / foot - 2.0) / 2.4).clamp(0.0, 1.0) as f32; let a = 0.36 * l as f32; if k > 0.0 { let g = 1.0 / l; let b = blk.read([(0.8 * q[0] + 0.6 * q[1]) * g + 5.1 * o as f64, (0.8 * q[1] - 0.6 * q[0]) * g, q[2] * g - 3.3 * o as f64]); t += k * a * (b[0] - 0.02) * 3.0; fray += k * a * b[1 + o % 3]; } else { lost += a * a; } l /= 2.05; if (l as f32) < 0.006 { break } }
        let g = s + t * (0.60 + 0.40 * calm) * (1.0 - 0.5 * dry) + 2.6 * dry * fray - 1.5 * dry * dry * c.max(0.05); let soft = (0.008 + 0.35 * foot as f32 + 0.5 * lost.sqrt() + 0.4 * dry * c.max(0.05)).min(0.6); let e = smooth(-0.7 * soft, soft, g) * smooth(-0.01, 0.05, hz + 0.06 * (t / c.max(0.02)).clamp(-1.0, 1.0)); if e <= 0.0 { return Some((0.0, 0.0)) }
        // water by height as in rising air, less what dry air from the side has taken (about .8 of it left low down, .3 near the top)
        let e = e * (1.0 - smooth(0.42, 0.72, dry) * (1.0 - ice)); /* what has dried out is thin all through, not a heap of specks */ /* 2 g/m3 more for each km of rise, .6 of it kept, drops growing from 7 to 12 um: 1.5 water / radius gives some 65 a km at 300 m and 130 at 1 km (DERIVED) */ let w = 22.0 + 112.0 * smooth(0.0, 1.5, hz).powf(0.55); let heart = 0.70 + 0.30 * smooth(0.0, 0.25, g); Some((e * (w * heart * (1.0 - 0.96 * smooth(0.0, 0.85, dry) * (1.0 - ice))).min(140.0), 0.0)) }
}
/// Where clouds in reach are taken from the pages and grown here instead.
pub struct Hold { pub c: V, pub r: f64, /** half width covered, km; for cumulus and for storms */ pub near: f64, pub far: f64, /** smallest half width grown */ pub least: f32 }
impl Hold { pub fn has(&self, d: V, big: bool, rad: f32) -> bool { let a = dot(d, self.c).clamp(-1.0, 1.0).acos() * self.r; a < if big { self.far } else { self.near } && (big || rad > self.least) } }
pub fn spot(d: V, dv: V, r: f64) -> V { unit(add(d, dv, -1.0 / r)) }
