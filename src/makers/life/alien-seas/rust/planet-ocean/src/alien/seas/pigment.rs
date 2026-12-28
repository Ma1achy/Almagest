#[path = "../../../../../../../../core/physics/light/planck.rs"]
mod planck;
use super::*;

pub fn best_light(w: &World, water: &Water, z: f32) -> f32 {
    let b = &water.bands;
    let mut m = (0.0, 550.0);
    for i in 0..N {
        let l = b.nm(i);
        let um = l * 1e-3;
        let ph = um * planck::weight(um, w.teff()) * (-water.k[i] * z).exp();
        if ph > m.0 {
            m = (ph, l);
        }
    }
    m.1
}
pub fn catchers(w: &World, water: &Water, z: f32, seed: u32) -> Vec<Dye> {
    if !w.oxygen {
        return vec![
            Dye(805.0, 25.0, 3.0),
            Dye(865.0, 30.0, 5.0),
            Dye(592.0, 18.0, 1.6),
            Dye(505.0, 42.0, 4.4),
            Dye(385.0, 30.0, 2.5),
        ];
    }
    let f = frac(hash(seed as i32, 3, 1, w.seed));
    let l = best_light(w, water, z);
    vec![
        Dye(l - 28.0 + w.lean.map_or(24.0 * (f - 0.5), |k| 12.0 * k), 58.0, 5.5 + 3.0 * f),
        Dye(425.0, 50.0, 5.0),
        Dye(676.0, 14.0, 1.6),
    ]
}
