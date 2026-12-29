//! Depth of cloud toward the star, stored on a block of points over a page (a "Beer shadow map" with height).
//!
//! Filled from the top down: a point's depth is that of the place its ray meets one level higher, plus the short stretch between,
//! so the whole block costs one or two field reads a point however low the star stands. A cloud sample then marches a few short steps
//! through the true field and reads the rest here. EXACT in the limit of small cells; the block is linear between points.
use crate::clouds::Sky;
use crate::m::{par, P};
use crate::noise::sc;
use crate::weather::{add, dot, frame, unit, V};

pub struct SunVol { c: V, e: V, n: V, r: f64, pub half: f64, pub nx: usize, pub z: Vec<f32>, s: V, d: Vec<f32>, pub cell: f64, pub reads: u64 }

impl SunVol {
    /// nz levels up to `top` km, closer together near the ground.
    pub fn build(sky: &Sky, s: V, c: V, half: f64, nx: usize, nz: usize, top: f64) -> SunVol {
        let (e, n) = frame(c);
        let z: Vec<f32> = (0..nz).map(|k| { let x = k as f64 / (nz - 1) as f64; (top * (0.55 * x + 0.45 * x * x)) as f32 }).collect();
        let cell = 2.0 * half / nx as f64;
        let mut v = SunVol { c, e, n, r: sky.r, half, nx, z, s, d: vec![0f32; nx * nx * nz], cell, reads: 0 };
        let me = P(v.d.as_mut_ptr()); let count = std::sync::atomic::AtomicU64::new(0);
        for k in (0..nz - 1).rev() {
            let v = &v; let above = me.slice((k + 1) * nx * nx, nx * nx); let dz = (v.z[k + 1] - v.z[k]) as f64;
            par(nx, |j| {
                let row = me.slice((k * nx + j) * nx, nx); let mut q = 0u64;
                for (i, out) in row.iter_mut().enumerate() {
                    let d = v.dir((i as f64 + 0.5) * cell - half, (j as f64 + 0.5) * cell - half); let rr = v.r + v.z[k] as f64; let p = sc(d, rr); let m = dot(d, s);
                    if m < -0.05 { *out = 300.0; continue }
                    // way along the ray to the next level, on a round planet
                    let l = -rr * m + (rr * rr * m * m + 2.0 * rr * dz + dz * dz).sqrt();
                    let end = add(p, s, l); let far = match v.uv(end) { Some((x, y)) => v.plane(above, x, y), None => 0.0 };
                    if far > 60.0 { *out = far; continue }
                    // clear air is leapt over
                    if let Some(way) = sky.clear(d, v.z[k], dz / l) { if way > l { *out = far; continue } }
                    let ns = (l / (1.4 * cell)).ceil().clamp(1.0, 24.0) as usize; let mut t = 0f32;
                    for a in 0..ns { let x = sky.cloud(add(p, s, l * (a as f64 + 0.5) / ns as f64), cell * 0.6); t += x.0 + x.1; if x.2[11] > 0.5 { t += sky.rain(add(p, s, l * (a as f64 + 0.5) / ns as f64), cell * 0.6, &x.2) } }
                    q += ns as u64; *out = far + t * (l / ns as f64) as f32;
                }
                count.fetch_add(q, std::sync::atomic::Ordering::Relaxed);
            });
        }
        v.reads = count.into_inner(); v
    }
    /// All levels, lowest first: for comparison with the compute shader.
    pub fn raw(&self) -> &[f32] { &self.d }
    fn dir(&self, x: f64, y: f64) -> V { let (x, y) = (x / self.r, y / self.r); let t = (x * x + y * y).sqrt().max(1e-12); let k = t.sin() / t; unit(add(add(sc(self.c, t.cos()), self.e, x * k), self.n, y * k)) }
    fn uv(&self, p: V) -> Option<(f64, f64)> {
        let (x, y, z) = (dot(p, self.e), dot(p, self.n), dot(p, self.c)); if z <= 0.0 { return None }
        let q = (x * x + y * y).sqrt(); let k = if q < 1e-9 { 1.0 } else { q.atan2(z) / q } * self.r / self.cell;
        let h = self.nx as f64 * 0.5; let (u, v) = (x * k + h - 0.5, y * k + h - 0.5);
        if u < 0.0 || v < 0.0 || u >= h * 2.0 - 1.001 || v >= h * 2.0 - 1.001 { None } else { Some((u, v)) }
    }
    #[inline] fn plane(&self, a: &[f32], u: f64, v: f64) -> f32 {
        let (i, j) = (u as usize, v as usize); let (x, y) = ((u - i as f64) as f32, (v - j as f64) as f32); let o = j * self.nx + i;
        (a[o] * (1.0 - x) + a[o + 1] * x) * (1.0 - y) + (a[o + self.nx] * (1.0 - x) + a[o + self.nx + 1] * x) * y
    }
    /// Depth from p to the star. None outside the block.
    pub fn read(&self, p: V) -> Option<f32> {
        let z = (dot(p, p).sqrt() - self.r) as f32; if z >= *self.z.last().unwrap() { return Some(0.0) }
        let (u, v) = self.uv(p)?; let k = self.z.partition_point(|&a| a <= z).clamp(1, self.z.len() - 1) - 1; let n2 = self.nx * self.nx;
        let f = ((z - self.z[k]) / (self.z[k + 1] - self.z[k])).clamp(0.0, 1.0);
        Some(self.plane(&self.d[k * n2..], u, v) * (1.0 - f) + self.plane(&self.d[(k + 1) * n2..], u, v) * f)
    }
    /// Height between levels at height z: a sample must march this far itself.
    pub fn step(&self, z: f32) -> f64 { let k = self.z.partition_point(|&a| a <= z).clamp(1, self.z.len() - 1); (self.z[k] - self.z[k - 1]) as f64 }
    /// Depth of all cloud on the line through p along the star's direction: read where it meets the ground.
    pub fn whole(&self, p: V) -> Option<f32> {
        let rr = dot(p, p).sqrt(); let m = dot(p, self.s) / rr; let g = self.r + 0.02; let q = rr * rr * m * m - (rr * rr - g * g);
        if q <= 0.0 || m <= 0.02 { return None } let l = rr * m - q.sqrt(); self.read(add(p, self.s, -l))
    }
}
