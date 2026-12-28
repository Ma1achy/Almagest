use crate::noise::*;
/// A stretch of like beds. slope: angle its face keeps, radians. bed: median thickness, m. Thicknesses are lognormal with spread `vary`.
#[derive(Clone, Copy, Debug)] pub struct Unit { pub z: f32, pub thick: f32, pub slope: f32, pub bed: f32, pub vary: f32, pub hard: f32, pub kind: u8 }
#[derive(Clone, Copy, Debug)] pub struct Bed { pub z: f32, pub thick: f32, pub unit: u32, pub id: u32 }
pub struct Strata { pub unit: Vec<Unit>, pub bed: Vec<Bed>, pub dip: f32, pub seed: u32 }
impl Strata {
    pub fn carbonate(seed: u32, dip: f32, lo: f32, hi: f32, big: f32) -> Strata {
        let (mut unit, mut bed) = (vec![], vec![]); let mut z = lo; let mut last = 9; let mut i = 0; while z < hi { let h = hash(i, 71, 0, seed); let r = bit(h, 1); let kind = if last == 2 { if r < 0.55 { 0 } else { 1 } } else if last == 0 { if r < 0.45 { 2 } else { 1 } } else if r < 0.42 { 0 } else if r < 0.7 { 2 } else { 1 };
            let q = (0.65 * bell(h, 2)).exp(); let (thick, slope, b, vary, hard) = match kind { 0 => (62.0 * q * big, 1.52, 4.6 * big, 0.8, 1.0), 1 => (24.0 * q * big, 1.12, 0.9 * big, 0.7, 0.6), _ => (13.0 * q * big, 0.70, 0.22 * big, 0.6, 0.15) };
            unit.push(Unit { z, thick, slope: slope + 0.05 * bell(h, 3), bed: b, vary, hard, kind }); let u = unit.len() as u32 - 1; let mut y = z; let mut k = 0; while y < z + thick { let g = hash(i, k, 5, seed); let t = (b * (vary * bell(g, 1)).exp()).min(z + thick - y).max(0.02); bed.push(Bed { z: y, thick: t, unit: u, id: g }); y += t; k += 1; }
            z += thick; last = kind; i += 1; }
        Strata { unit, bed, dip, seed }
    }
}
