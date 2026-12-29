//! One ring piece: a broken fragment, more or less worn, with frost on it. Signed distance in units of its ball (radius 1).
//! Causes, in order: it broke (random flat-ish faces with self-affine fracture roughness, H = .8, as measured on broken solids); chips flew off
//! (hollow scars); it wore down in slow bumps (corners rounded); fine grains stuck to it (a real heap of small balls, with hollows between).
use crate::place::{Kind, Rng, mix};
#[inline] pub fn h3(i: i32, j: i32, k: i32, s: u32) -> u32 { let mut h = (i as u32).wrapping_mul(0x8da6b343) ^ (j as u32).wrapping_mul(0xd8163841) ^ (k as u32).wrapping_mul(0xcb1ab31f) ^ s.wrapping_mul(0x9e3779b1); h = (h ^ (h >> 16)).wrapping_mul(0x7feb352d); h = (h ^ (h >> 15)).wrapping_mul(0x846ca68b); h ^ (h >> 16) }
#[inline] fn f01(h: u32) -> f32 { (h >> 8) as f32 * (1.0 / 16777216.0) }
/// Gradient noise, about -1..1.
#[inline] pub fn gn(p: [f32; 3], s: u32) -> f32 {
    let (fx, fy, fz) = (p[0].floor(), p[1].floor(), p[2].floor()); let (i, j, k) = (fx as i32, fy as i32, fz as i32); let (x, y, z) = (p[0] - fx, p[1] - fy, p[2] - fz); let e = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0); let (u, v, w) = (e(x), e(y), e(z));
    let g = |a: i32, b: i32, c: i32, x: f32, y: f32, z: f32| { let h = h3(i + a, j + b, k + c, s); let q = [((h & 1023) as f32) - 511.5, ((h >> 10 & 1023) as f32) - 511.5, ((h >> 20 & 1023) as f32) - 511.5]; (q[0] * x + q[1] * y + q[2] * z) * (1.0 / 511.5) };
    let l = |a: f32, b: f32, t: f32| a + t * (b - a);
    1.35 * l(l(l(g(0, 0, 0, x, y, z), g(1, 0, 0, x - 1.0, y, z), u), l(g(0, 1, 0, x, y - 1.0, z), g(1, 1, 0, x - 1.0, y - 1.0, z), u), v), l(l(g(0, 0, 1, x, y, z - 1.0), g(1, 0, 1, x - 1.0, y, z - 1.0), u), l(g(0, 1, 1, x, y - 1.0, z - 1.0), g(1, 1, 1, x - 1.0, y - 1.0, z - 1.0), u), v), w)
}
/// Balls of random size, one per cell: distance to the nearest skin, in cells. Real hollows are left between them.
#[inline] pub fn grains(p: [f32; 3], s: u32) -> f32 {
    let (i, j, k) = ((p[0] - 0.5).floor() as i32, (p[1] - 0.5).floor() as i32, (p[2] - 0.5).floor() as i32); let mut m = 9f32;
    for q in 0..8 { let (a, b, c) = (i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)); let h = h3(a, b, c, s); let h2 = h.wrapping_mul(0x2c1b3c6d) ^ (h >> 13); let e = [p[0] - a as f32 - 0.5 - 0.6 * (f01(h) - 0.5), p[1] - b as f32 - 0.5 - 0.6 * (f01(h2) - 0.5), p[2] - c as f32 - 0.5 - 0.6 * (f01(h2.wrapping_mul(0x297a2d39)) - 0.5)]; let r = 0.34 + 0.34 * f01(h2.wrapping_mul(0x1b56c4e9)); m = m.min((e[0] * e[0] + e[1] * e[1] + e[2] * e[2]).sqrt() - r); }
    m
}
#[inline] fn smax(a: f32, b: f32, k: f32) -> f32 { let h = (k - (a - b).abs()).max(0.0); a.max(b) + h * h * 0.25 / k }
const NP: usize = 13;
pub struct Shape { pub id: u32, pub n: usize, pl: [[f32; 4]; NP], round: f32, sc: [[f32; 4]; 4], ns: usize, ax: [f32; 3], pub wear: f32, pub frost: f32, rough: f32, off: [f32; 3], s: u32, grain: f32, pub fresh: u32, pub clear: f32, warp: f32, r: f32 }
impl Shape {
    pub fn new(k: &Kind, id: u32, r: f32) -> Shape {
        let mut g = Rng(mix(id as u64 ^ 0x77aa_0000_0000)); let rock = k.rock as f32; let mut pl = [[0f32; 4]; NP]; let n = 7 + (g.u() * 6.0) as usize;
        // faces spread over the sphere (each new one keeps away from the last ones), at unequal depths: ragged blocks, slabs and wedges
        for i in 0..n { let mut best = [0f32; 3]; let mut bd = 9f32; for _ in 0..5 { let z = 2.0 * g.u() - 1.0; let a = std::f64::consts::TAU * g.u(); let s = (1.0 - z * z).sqrt(); let v = [(s * a.cos()) as f32, (s * a.sin()) as f32, z as f32]; let m = pl[..i].iter().map(|p| p[0] * v[0] + p[1] * v[1] + p[2] * v[2]).fold(-1.0, f32::max); if m < bd { bd = m; best = v; } } pl[i] = [best[0], best[1], best[2], (0.55 + 0.37 * g.u()) as f32]; }
        let big = ((r / 0.5).max(0.02).ln() * 0.10).clamp(-0.16, 0.14); let wear = ((k.wear as f32 + 1.6 * big) + 0.42 * (g.u() as f32 - 0.5)).clamp(0.03, 1.0);
        let mut sc = [[0f32; 4]; 4]; let ns = (g.u() * 3.6 * (1.0 - 0.4 * wear as f64)) as usize; for i in 0..ns.min(4) { let z = 2.0 * g.u() - 1.0; let a = std::f64::consts::TAU * g.u(); let s = (1.0 - z * z).sqrt(); let rr = 0.25 + 0.55 * g.u(); let d = 0.72 + rr * (0.62 + 0.25 * g.u()); sc[i] = [(s * a.cos() * d) as f32, (s * a.sin() * d) as f32, (z * d) as f32, rr as f32]; }
        let (a, b) = (0.74 + 0.26 * g.u() as f32, 0.62 + 0.38 * g.u() as f32); let frost = ((k.frost as f32) * (0.25 + 1.35 * g.u() as f32) * (0.35 + 0.9 * wear)).clamp(0.0, 1.0); let fr = if g.u() < 0.75 { 1 } else { 2 + (g.u() * 2.0) as usize }; let mut fresh = 0u32; for _ in 0..fr { if g.u() < (1.15 - wear as f64) { fresh |= 1 << (g.u() * n as f64) as u32; } }
        Shape { id, n, pl, round: 0.015 + 0.24 * wear, sc, ns: ns.min(4), ax: [1.0, a, b], wear, frost, rough: (if rock > 0.5 { 0.085 } else { 0.10 }) * (1.25 - 0.45 * wear), off: [(g.u() * 97.0) as f32, (g.u() * 97.0) as f32, (g.u() * 97.0) as f32], s: (id >> 7) ^ id, grain: (0.05 / r.max(0.05)).clamp(0.012, 0.10), fresh, clear: (k.clear * (0.3 + 1.4 * g.u())).min(1.0) as f32, warp: 0.10 + 0.10 * g.u() as f32, r }
    }
    /// Distance to the skin; also how fresh the face there is, 0 to 1, blended across edges. oct: layers of roughness (0: enough to touch; more as the piece fills the view).
    #[inline] pub fn at(&self, p0: [f32; 3], oct: usize) -> (f32, f32) {
        let o = self.off; let w = self.warp; let q = [p0[0] * 1.35 + o[0], p0[1] * 1.35 + o[1], p0[2] * 1.35 + o[2]];
        let (wa, wb) = (gn(q, self.s), gn([q[1] + 7.7, q[2] - 3.1, q[0] + 1.9], self.s ^ 5)); let p = [(p0[0] + w * wa) / self.ax[0], (p0[1] + w * wb) / self.ax[1], (p0[2] - w * wa) / self.ax[2]];
        let mut d = -9f32; let (mut mf, mut mn) = (-9f32, -9f32); for i in 0..self.n { let a = &self.pl[i]; let e = a[0] * p[0] + a[1] * p[1] + a[2] * p[2] - a[3]; if self.fresh >> i & 1 == 1 { mf = mf.max(e); } else { mn = mn.max(e); } d = smax(d, e, self.round); }
        d = smax(d, (p[0] * p[0] + p[1] * p[1] + p[2] * p[2]).sqrt() - 1.0, 0.16) * self.ax[2];          // corners knocked off, before the roughness goes on: no trace of the ball is left
        for i in 0..self.ns { let c = &self.sc[i]; let z = 1.0 + 0.8 * wa; let e = ((p0[0] - c[0] + 0.22 * wb).powi(2) * z + (p0[1] - c[1] - 0.22 * wa).powi(2) + (p0[2] - c[2] + 0.2 * wb).powi(2) / z).sqrt() - c[3]; if self.wear < 0.45 { mf = mf.max(-e); } else { mn = mn.max(-e); } d = smax(d, -e, 0.02 + 0.5 * self.round * 0.5); }
        let f = (0.5 + (mf - mn) / 0.07).clamp(0.0, 1.0);
        if oct > 0 && d > 0.30 { return (d - 0.22, f); }                    // still far: the roughness cannot reach here
        // broken skin: each finer layer .57 as high (H = .8); the two coarsest are ridged, with rounded crests, so it steps and splinters (sharp crests drew worm-like lines on clear ice)
        if oct > 0 && d < 0.35 {
            let frost_top = if oct > 2 && self.frost > 0.03 { 1.4 * self.grain } else { 0.0 }; let mut a = self.rough * (1.0 - 0.2 * f); let mut fr = 2.3f32; let mut s = 0.0;
            for l in 0..oct.min(9) { let n = gn([p0[0] * fr + o[1], p0[1] * fr + o[2], p0[2] * fr + o[0]], self.s.wrapping_add(l as u32 * 31 + 9)); s += a * if l < 2 { 0.62 - 1.45 * (n * n + 0.022).sqrt() * (1.0 - 0.45 * self.wear) + 0.45 * self.wear * (n * 0.8 - 0.1) } else { 0.95 * n }; a *= 0.57; fr *= 2.03; let rest = 2.1 * a; if d + 0.8 * s > 2.2 * rest + frost_top { return (d + 0.8 * s - rest - frost_top, f); } }      // the finer layers cannot reach this far: stop here
            d += s * 0.8;
        }
        // grains lying on it, thickest where it was left alone; two sizes, touching, open between
        if oct > 2 && self.frost > 0.03 && d < 2.4 * self.grain && d > -2.0 * self.grain {
            let c = 0.5 + 0.62 * gn([q[0] * 1.7, q[1] * 1.7, q[2] * 1.7], self.s ^ 91) + 0.35 * gn([q[0] * 4.6, q[1] * 4.6, q[2] * 4.6], self.s ^ 17); let cover = ((self.frost * 1.5 - c) * 2.6).clamp(0.0, 1.0) * (1.0 - 0.88 * f);
            if cover > 0.01 { let g = self.grain; let mut sk = d; for (z, k) in [(g, 0u32), (g * 0.43, 1)] { let b = grains([p0[0] / z + o[2], p0[1] / z + o[0], p0[2] / z + o[1]], self.s ^ (40 + k)) * z; let layer = b.max(d - 1.25 * z * cover - 0.1 * z); sk = sk.min(layer); if oct < 4 { break; } } d = sk; }
        }
        (d.max((p0[0] * p0[0] + p0[1] * p0[1] + p0[2] * p0[2]).sqrt() - 1.0), f)
    }
    /// How far the skin stands from the centre along a direction.
    pub fn reach(&self, v: [f32; 3]) -> f32 { let mut t = 1.0f32; for _ in 0..6 { let d = self.at([v[0] * t, v[1] * t, v[2] * t], 0).0; if d < 0.02 { break; } t -= 1.1 * d; if t < 0.25 { break; } } t }
    pub fn radius(&self) -> f32 { self.r }
    /// For the shader (body/ice.wgsl), WORDS numbers: twelve faces (way, depth), four scars, then what the skin is made with; whole numbers by their bits.
    pub fn words(&self, out: &mut Vec<f32>) {
        for p in &self.pl[..12] { out.extend_from_slice(p); } for c in &self.sc { out.extend_from_slice(c); } let w = f32::from_bits;
        out.extend_from_slice(&[w(self.n as u32), w(self.ns as u32), w(self.fresh), w(self.s), self.ax[1], self.ax[2], self.round, self.rough, self.off[0], self.off[1], self.off[2], self.grain, self.wear, self.frost, self.clear, self.warp]);
    }
}
pub const WORDS: usize = 80;
