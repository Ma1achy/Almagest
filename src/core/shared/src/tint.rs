// Shared part: colour with a cause. Reflectances are linear sRGB, from the ranges named in the document; each change has a maker and a place.
use crate::{stone_noise::*, v32::*};
/// What a spot of carbonate rock has been through, each 0..1.
#[derive(Clone, Copy, Default)] pub struct Lived { pub fresh: f32, pub crack: f32, /** rain runs here */ pub run: f32, /** seeps leave iron */ pub rust: f32, /** life: dark crusts, then grey and orange lichen */ pub crust: f32, pub dust: f32, pub kind: u8, pub bed: u32 }
pub fn carbonate(p: V, l: &Lived, fp: f32, s: u32) -> V {
    let b = bell(l.bed, 21); let base = match l.kind { 0 => V(0.335, 0.313, 0.275), 1 => V(0.255, 0.232, 0.195), _ => V(0.205, 0.170, 0.130) }; let mut c = base * (1.0 + 0.17 * b);
    let warm = bell(l.bed, 22) * 0.05; c = V(c.0 * (1.0 + warm), c.1, c.2 * (1.0 - 1.6 * warm));
    // weathered skin is grey, its tone drifts over metres
    let m = fbm(p * (1.0 / 6.0), 0.62, fp / 6.0, s + 1); c = c * (1.0 + 0.30 * m); let g = V::all(c.lum() * 0.97); c = mix(c, g, 0.25 * (1.0 - l.fresh));
    // newly broken faces show the inside: paler, ochre where iron came with the water
    let o = sat(0.5 + 0.9 * fbm(p * (1.0 / 9.0), 0.6, fp / 9.0, s + 2)); c = mix(c, mix(V(0.44, 0.405, 0.35), V(0.43, 0.315, 0.185), o), 0.75 * l.fresh); c = mix(c, V(0.30, 0.165, 0.085), 0.55 * l.rust);
    // dark crust of algae and lichen where rain runs
    c = mix(c, V(0.062, 0.062, 0.058), 0.80 * l.run); let k = smooth(0.05, 0.6, fbm(p * 0.9, 0.7, fp * 0.9, s + 3) + 0.45 * l.crust - 0.2) * l.crust; c = mix(c, V(0.115, 0.115, 0.105), 0.6 * k);
    c = mix(c, V(0.30, 0.275, 0.23), 0.6 * l.dust); c * (1.0 - 0.45 * l.crack)
}
