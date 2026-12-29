//! Bricks of grown clouds, for the engine's one tree: each is poured alone from the puffs of grow.rs, by the rule of `Vox::build`.
use crate::{grow::{Puff, Seed, Vox}, m::smooth, weather::V};
/// As in grow.rs: what stands where no puff reaches, km.
const FAR: f32 = 0.7;
/// Cells a side of a brick in the engine's tree, and with one more cell all round, as they are stored.
pub const BRICK: i64 = 16; pub const STORED: usize = 18;
/// Clouds of a block that are not poured yet: their puffs, sorted by the bricks they touch. Any brick of any size can be poured alone, in any order.
/// Cells are counted east and north from the block's middle and up from the ground, whose cell lies half under it.
pub struct Stock { pub v: Vox, puffs: Vec<Puff>, /** bricks each way, first one of each way */ pub n: [i64; 3], pub lo: [i64; 3], bins: Vec<Vec<u32>>, held: Vec<bool> }
impl Stock {
    pub fn build(c: V, r: f64, half: f64, nx: usize, top: f64, clouds: &[Seed], clock: f64) -> Stock {
        let (v, puffs) = Vox::stand(c, r, half, nx, top, clouds, clock); let nz = v.nz; let cell = v.cell; let side = (nx as i64 / 2 + BRICK - 1) / BRICK; let n = [2 * side, 2 * side, (nz as i64 + BRICK - 1) / BRICK]; let lo = [-side, -side, 0];
        let mut bins = vec![vec![]; (n[0] * n[1] * n[2]) as usize]; let mut held = vec![false; bins.len()]; let cf = cell as f32;
        for (i, q) in puffs.iter().enumerate() { for writes in [true, false] { let m = if writes { Self::reach(q, cf) } else { q.r + FAR / q.q }; let at = [q.p[0] / cf, q.p[1] / cf, q.p[2] / cf + 0.5]; let w = [m / cf, m / cf, m * q.q / cf];
            let a = [0, 1, 2].map(|k| ((((at[k] - w[k]) as f64).floor() as i64 - 1).div_euclid(BRICK) - lo[k]).max(0)); let b = [0, 1, 2].map(|k| ((((at[k] + w[k]) as f64).ceil() as i64 + 1).div_euclid(BRICK) - lo[k]).min(n[k] - 1));
            for z in a[2]..=b[2] { for y in a[1]..=b[1] { for x in a[0]..=b[0] { let o = ((z * n[1] + y) * n[0] + x) as usize; if writes { held[o] = true } else { bins[o].push(i as u32) } } } } } }
        Stock { v, puffs, n, lo, bins, held }
    }
    /// How far from its middle a puff writes (`Vox::build`).
    fn reach(q: &Puff, cf: f32) -> f32 { q.r + (FAR.max(4.0 * cf) * 0.6).min(q.r * 0.8 + 3.0 * cf) }
    /// Bricks of the finest size that puffs touch.
    pub fn held(&self) -> Vec<f32> { self.held.iter().map(|b| *b as u32 as f32).collect() }
    /// The brick at (x, y, z) whose cells are `s` of the finest wide: depth and dryness, STORED^3. Their shapes are those of the finest cells whatever the size, so nothing swells or shrinks where one size passes into another.
    /// Beyond two cells from a cloud a cell holds nine tenths of the way to the nearest puff at least, as `clear` has it, and no more than that of .7 km: a ray may leap so far and not pass into one.
    pub fn brick(&self, s: i64, at: [i64; 3]) -> Vec<[f32; 2]> {
        let cf = self.v.cell as f32; let far = FAR.max(4.0 * cf); let h = self.v.half as f32; let mid = (self.v.nx / 2) as f32; let mut d = vec![[-far, 0.0f32]; STORED * STORED * STORED]; let mut away = vec![FAR; d.len()]; let mut l: Vec<u32> = vec![];
        for z in at[2] * s - 1..=(at[2] + 1) * s { for y in at[1] * s - 1..=(at[1] + 1) * s { for x in at[0] * s - 1..=(at[0] + 1) * s { let q = [x - self.lo[0], y - self.lo[1], z - self.lo[2]]; if (0..3).any(|k| q[k] < 0 || q[k] >= self.n[k]) { continue } l.extend(&self.bins[((q[2] * self.n[1] + q[1]) * self.n[0] + q[0]) as usize]) } } } l.sort_unstable(); l.dedup();
        let first = at.map(|a| a * BRICK - 1); let sf = s as f32; let x_of = |k: usize, i: usize| (((first[k] + i as i64) as f32 + 0.5) * sf + mid) * cf - h; let z_of = |i: usize| (((first[2] + i as i64) as f32 + 0.5) * sf - 0.5) * cf;
        let span = |k: usize, a: f32, b: f32| -> (usize, usize) { let g = |x: f32| ((x + h) / cf - mid) / sf - 0.5 - first[k] as f32; (g(a).floor().max(0.0) as usize, (g(b).ceil() + 1.0).clamp(0.0, STORED as f32) as usize) };
        for i in l { let mut q = self.puffs[i as usize]; let up = q.r * q.q + far * 0.6; /* finer than a voxel: as `build` */ q.r *= smooth(0.7, 2.0, q.r / cf); if q.r < 0.1 * cf { continue } let m = Self::reach(&q, cf); let wide = m.max(q.r + FAR / q.q); let k_ = (0.07 * q.r).max(0.25 * cf); let (a, b) = span(0, q.p[0] - wide, q.p[0] + wide); let (a2, b2) = span(1, q.p[1] - wide, q.p[1] + wide);
            for k in 0..STORED { let z = z_of(k); let dz = (z - q.p[2]) / q.q; if dz.abs() > wide { continue } let writes = z >= q.p[2] - up - cf && z <= q.p[2] + up + cf;
                for j in a2..b2 { let y = x_of(1, j) - q.p[1]; for i in a..b { let x = x_of(0, i) - q.p[0]; let l = (x * x + y * y + dz * dz).sqrt(); if l > wide { continue } let o = (k * STORED + j) * STORED + i; away[o] = away[o].min((l - q.r).max(0.0) * q.q); if !writes || l > m { continue }
                    let f = ((q.r - l) * if l > 0.0 { (q.q + (1.0 - q.q) * ((x * x + y * y).sqrt() / l)).min(1.0) } else { 1.0 }).min(z - q.base);
                    let c = &mut d[o]; let w = c[0]; let t = (0.5 + 0.5 * (f - w) / k_).clamp(0.0, 1.0); c[0] = w + (f - w) * t + k_ * t * (1.0 - t); c[1] += (q.dry - c[1]) * t; } } } }
        let near = -2.0 * cf; for (c, a) in d.iter_mut().zip(&away) { if c[0] < near { c[0] = (-0.9 * a).min(near) } } d
    }
}
