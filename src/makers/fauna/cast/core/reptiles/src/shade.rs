//! Light on skin. Pigments, crystal cells and films in, a share of light for each of three waves out; the band is only three numbers.
use crate::{geo::*, m::*};
/// Middle waves of the three colours the tracer carries, nm.
#[derive(Clone, Copy)] pub struct Band { pub nm: [f32; 3] }
impl Band { pub const SEEN: Band = Band { nm: [610.0, 550.0, 465.0] }; pub const NEAR: Band = Band { nm: [850.0, 850.0, 850.0] };
    pub fn is_near(&self) -> bool { self.nm[0] > 700.0 } }
/// Melanin takes in light as wave^-3.3 or so (PRIOR), one unit is optical depth 1 for one pass at 550 nm.
pub fn melanin(nm: f32) -> f32 { (nm / 550.0).powf(-3.3) }
/// Yellow (pteridine, carotenoid) falls off steeply past 500 nm; the red kinds (drosopterin) past 570 nm (PRIOR shapes).
pub fn yellow(nm: f32) -> f32 { 1.0 / (1.0 + ((nm - 505.0) / 11.0).exp()) }
pub fn red(nm: f32) -> f32 { 1.0 / (1.0 + ((nm - 580.0) / 13.0).exp()) }
/// Share of diffuse light sent back by skin: yellow layer over crystal cells over dark cells over pale fibre. Reflected plus taken in is one.
pub fn skin(s: &Stuff, nm: f32) -> f32 {
    let y = s.yel * ((1.0 - s.red) * yellow(nm) + s.red * red(nm)); let ty = (-2.0 * y).exp(); let m = s.mel * melanin(nm); let tm = (-2.0 * m).exp();
    let band = (-((nm - s.peak) / if nm < s.peak { 85.0 } else { 70.0 }).powi(2)).exp(); let ir = (s.blue * band).min(0.95); let fibre = 0.62 * (1.0 - 0.5 * smooth(900.0, 1500.0, nm)); // pale fibre under all, water takes it past 1 um
    let deep = fibre * tm; let r = ir + (1.0 - ir) * (1.0 - ir) * deep / (1.0 - ir * deep); let top = (-0.35 * m).exp(); (ty * r * top).min(0.97) }
pub fn skin3(s: &Stuff, b: &Band) -> V { V(skin(s, b.nm[0]), skin(s, b.nm[1]), skin(s, b.nm[2])) }
pub fn ggx(nh: f32, a: f32) -> f32 { let a2 = a * a; let q = nh * nh * (a2 - 1.0) + 1.0; a2 / (3.14159265 * q * q) }
pub fn vis(nl: f32, nv: f32, a: f32) -> f32 { let k = a * 0.5; 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)) }
pub fn fres(f0: f32, c: f32) -> f32 { f0 + (1.0 - f0) * (1.0 - c).max(0.0).powi(5) }
/// A clear film of thickness d (nm) and index n on horn: what one wave gets back, two beams summed.
pub fn film(nm: f32, d: f32, n: f32, c: f32) -> f32 { let ct = (1.0 - (1.0 - c * c) / (n * n)).max(0.0).sqrt(); let ph = 4.0 * 3.14159265 * n * d * ct / nm; 1.0 - ph.cos() }
/// How far light wanders in skin before it comes out again, mm, by wave (PRIOR, from measured human and pig skin; horn-covered skin less).
pub fn wander(s: &Stuff, nm: f32) -> f32 { let l = if nm > 700.0 { 1.3 } else { 0.95 * smooth(430.0, 660.0, nm) + 0.16 }; l * (0.16 + 0.60 * s.soft + 0.5 * s.thin) / (1.0 + 1.3 * s.mel) }
#[cfg(test)] mod tests { use super::*;
    #[test] fn light_is_never_made() { for i in 0..4000 { let g = |k: usize| noise(V(i as f32 * 1.37 + 0.5, k as f32 * 7.7 + 0.3, 0.5)) * 0.5 + 0.5; let s = Stuff { mel: 5.0 * g(1), yel: 3.0 * g(2), red: g(3), blue: g(4), peak: 420.0 + 300.0 * g(5), ..Default::default() }; for nm in [400.0, 465.0, 550.0, 610.0, 850.0, 1200.0] { let r = skin(&s, nm); assert!((0.0..=1.0).contains(&r), "{r}"); } } }
    #[test] fn green_is_yellow_over_blue() { let blue = Stuff { mel: 1.5, yel: 0.0, red: 0.0, blue: 0.4, peak: 500.0, ..Default::default() }; let green = Stuff { yel: 1.2, ..blue }; let b = skin3(&blue, &Band::SEEN); let g = skin3(&green, &Band::SEEN); assert!(b.2 > b.0 && g.1 > 1.8 * g.2 && g.1 > g.0); }
    #[test] fn dark_skin_is_paler_in_the_near_infrared() { let s = Stuff { mel: 1.2, yel: 0.4, red: 0.6, blue: 0.0, ..Default::default() }; assert!(skin(&s, 850.0) > 2.0 * skin(&s, 550.0)); }
}
