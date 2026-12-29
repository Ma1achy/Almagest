// Shared part: steep rock. A cliff is a sheet over (way along the wall, height) that gives depth into the hill, so a face is never stretched,
// and beds, joints, missing blocks and overhangs are real form. What a bed is made of comes from `Unit`; what happened to it from `wear`.
use crate::{stone_noise::*, v32::*};
/// A stretch of like beds. slope: angle its face keeps, radians. bed: median thickness, m. Thicknesses are lognormal with spread `vary`.
#[derive(Clone, Copy, Debug)] pub struct Unit { pub z: f32, pub thick: f32, pub slope: f32, pub bed: f32, pub vary: f32, pub hard: f32, pub kind: u8 }
#[derive(Clone, Copy, Debug)] pub struct Bed { pub z: f32, pub thick: f32, pub unit: u32, pub id: u32 }
pub struct Strata { pub unit: Vec<Unit>, pub bed: Vec<Bed>, pub dip: f32, pub seed: u32 }
impl Strata {
    /// Limestone or dolomite with marl: cliff-makers, bedded steps and soft benches in uneven turn.
    pub fn carbonate(seed: u32, dip: f32, lo: f32, hi: f32, big: f32) -> Strata {
        let (mut unit, mut bed) = (vec![], vec![]); let mut z = lo; let mut last = 9; let mut i = 0; while z < hi { let h = hash(i, 71, 0, seed); let r = bit(h, 1); let kind = if last == 2 { if r < 0.55 { 0 } else { 1 } } else if last == 0 { if r < 0.45 { 2 } else { 1 } } else if r < 0.42 { 0 } else if r < 0.7 { 2 } else { 1 };
            let q = (0.65 * bell(h, 2)).exp(); let (thick, slope, b, vary, hard) = match kind { 0 => (62.0 * q * big, 1.52, 4.6 * big, 0.8, 1.0), 1 => (24.0 * q * big, 1.12, 0.9 * big, 0.7, 0.6), _ => (13.0 * q * big, 0.70, 0.22 * big, 0.6, 0.15) };
            unit.push(Unit { z, thick, slope: slope + 0.05 * bell(h, 3), bed: b, vary, hard, kind }); let u = unit.len() as u32 - 1; let mut y = z; let mut k = 0; while y < z + thick { let g = hash(i, k, 5, seed); let t = (b * (vary * bell(g, 1)).exp()).min(z + thick - y).max(0.02); bed.push(Bed { z: y, thick: t, unit: u, id: g }); y += t; k += 1; }
            z += thick; last = kind; i += 1; }
        Strata { unit, bed, dip, seed }
    }
    #[inline] pub fn find(&self, z: f32) -> &Bed { let i = self.bed.partition_point(|b| b.z <= z); &self.bed[i.max(1) - 1] }
}
/// A jittered row of cells: number, distance to the left and right edge, width; all in cells.
#[inline] pub fn row(x: f32, jit: f32, s: u32) -> (i32, f32, f32) { let i = x.floor(); let e = |k: f32| k + jit * (bit(hash(k as i32, 13, 0, s), 1) - 0.5); let (mut a, mut b, mut n) = (e(i), e(i + 1.0), i); if x < a { b = a; a = e(i - 1.0); n = i - 1.0; } else if x > b { a = b; b = e(i + 2.0); n = i + 1.0; } (n as i32, x - a, b - x) }
#[derive(Clone, Copy, Default, Debug)] pub struct Face { /** into the rock, m */ pub out: f32, /** 0 old skin, 1 newly broken */ pub fresh: f32, /** in a parting or joint, 0..1 */ pub crack: f32, pub bed: u32, pub kind: u8, pub hard: f32, /** height in the bed, 0..1 */ pub up: f32, /** shelter from rain: under a roof */ pub dry: f32 }
impl Strata {
    /// Form of the rock face at s along and z up, detail down to `fp` metres. The mean over blocks is near zero, so far and near agree.
    pub fn face(&self, s: f32, z: f32, fp: f32) -> Face {
        let sd = self.seed; let y = z + self.dip * s + 3.0 * gn(V(s / 260.0, z / 500.0, 1.5), sd + 1) + 0.25 * gn(V(s / 9.0, z / 14.0, 0.5), sd + 2); let b = self.find(y); let b = if bit(b.id, 31) < 0.22 && gn(V(s / (30.0 * b.thick.max(0.5)), bit(b.id, 32) * 60.0, 0.5), sd + 41) > 0.05 { self.find((b.z - 0.01).max(self.bed[0].z)) } else { b }; let u = &self.unit[b.unit as usize]; let up = ((y - b.z) / b.thick).min(1.0); let h = b.id; let mut f = Face { bed: if u.kind == 2 { hash(b.unit as i32, 1, 1, sd) } else { h }, kind: u.kind, hard: u.hard, up, ..Face::default() };
        // scars: where rock has fallen lately, blocks are missing together
        let scar = fbm(V(s / 38.0, z / 26.0, 4.5), 0.55, 0.1, sd + 3); let wear = fbm(V(s / 14.0, z / 6.0, 9.5), 0.6, 0.15, sd + 4);
        // master joints cut many beds; two sets that lean apart
        let w1 = 17.0; let (p1, l1, r1) = row((s + 0.10 * z + 1.6 * gn(V(s / 21.0, z / 17.0, 2.5), sd + 5)) / w1, 0.8, sd + 6); let w2 = 5.3; let (p2, l2, r2) = row((s - 0.17 * z + 0.8 * gn(V(s / 8.0, z / 9.0, 3.5), sd + 7)) / w2, 0.85, sd + 8);
        let g1 = hash(p1, b.unit as i32, 1, sd + 9); let g2 = hash(p2, b.unit as i32 * 3 + (up * 0.0) as i32, 2, sd + 9); let big = u.hard;
        f.out += big * (1.9 * bell(g1, 1) + 0.75 * bell(g2, 1)); f.out += big * ((l1 - r1) * 0.5 * w1 * 0.10 * bell(g1, 2) + (l2 - r2) * 0.5 * w2 * 0.10 * bell(g2, 2));
        let e1 = l1.min(r1) * w1; let e2 = l2.min(r2) * w2; let gap = |e: f32, w: f32| (-(e / w.max(0.6 * fp)).powi(2)).exp() * (w / w.max(0.6 * fp));
        let a1 = 0.10 + 0.5 * bit(hash(p1, 3, 3, sd), 1).powi(3); let a2 = 0.05 + 0.18 * bit(hash(p2, 4, 3, sd), 1).powi(3); let j1 = gap(e1, a1) * big; let j2 = gap(e2, a2) * big; f.out += 1.4 * a1 * 3.0 * j1 + a2 * 3.0 * j2;
        // beds stand out or back, by their own hardness, changing along the wall
        let t = b.thick.min(2.2); f.out += t * 0.30 * bell(h, 1) * (0.5 + u.hard) + 0.12 * t * gn(V(s / 11.0, bit(h, 4) * 90.0, 0.5), sd + 10);
        // blocks of one bed: joints at about the bed's own thickness
        let w = (b.thick * (0.7 + 1.1 * bit(h, 5))).max(0.22); if w > 1.5 * fp { let (k, l, r) = row((s + 0.12 * (y - b.z) * bell(h, 6)) / w + 31.0 * bit(h, 7), 0.75, h); let q = hash(k, 0, 7, h); let lost = 0.10 + 0.55 * smooth(0.05, 0.55, scar) + 0.18 * sat(wear); let gone = (bit(q, 1) < lost) as i32 as f32;
            f.out += t * (0.10 * bell(q, 2) + gone * (0.25 + 0.85 * bit(q, 3))); f.fresh = f.fresh.max(gone * (0.3 + 0.7 * bit(q, 4)) * smooth(-0.1, 0.5, scar));
            f.out += (l - r) * 0.5 * w * 0.16 * bell(q, 5) + (up - 0.5) * t * 0.14 * bell(q, 6); let e = l.min(r) * w; let a = 0.015 + 0.05 * bit(q, 7).powi(2); let j = gap(e, a); f.out += 2.6 * a * j; f.crack = f.crack.max(j);
            let c = e.min(up.min(1.0 - up) * b.thick); let rr = 0.05 + 0.10 * bit(q, 8); if c < rr { f.out += 0.55 * rr * (1.0 - c / rr).powi(2); } }
        // partings: soft seams between beds, deeper where the change is great
        let e = up.min(1.0 - up) * b.thick; let ih = hash((if up < 0.5 { b.z } else { b.z + b.thick } * 50.0) as i32, 0, 9, sd); let a = 0.012 + 0.09 * bit(ih, 1).powi(3) * (0.4 + b.thick.min(1.0)); let j = gap(e, a) * smooth(-0.6, 0.2, gn(V(s / 5.0, bit(ih, 2) * 70.0, 0.5), sd + 11) + 0.35); f.out += 3.2 * a * j; f.crack = f.crack.max(j).max(0.8 * j1).max(0.6 * j2);
        // rock itself: broken in facets, then rough down to the grain (Hurst about 0.8)
        let k = 0.4 + 0.6 * u.hard; for (l, a) in [(9.0f32, 1.5f32), (3.4, 0.62), (1.3, 0.26), (0.5, 0.11)] { if l > 2.5 * fp { f.out += k * a * smooth(2.5, 5.0, l / fp) * facet(V(s / l, z / (l * 0.8), l), 1.1, sd + 14 + (l * 10.0) as u32); } }
        f.out += 0.30 * k * fbm(V(s / 4.2, z / 3.1, 0.5), 0.56, fp / 4.0, sd + 12);
        f.fresh = f.fresh.max(smooth(0.42, 0.75, scar) * 0.8); f.dry = 0.0; f
    }
}
