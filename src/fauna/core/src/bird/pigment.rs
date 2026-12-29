//! What a feather is made of. No stored colours: amounts of pigment and layer thickness only; the light they send back is engine/matter/feather.ts.
//! Labels as in birds.md: SEARCH (search summary), PRIOR (memory), OURS (chosen).
use crate::bird::m::*;
/// Amounts against the scattering of clean white barbs (absorption over scattering at 550 nm): dark and rusty melanin, yellow and red carotenoid;
/// `blue`: ordered pores in the barbs that scatter one band back, centred on `peak` nm; `film`: optical thickness in nm of the layer over the barbules (0 = none).
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Pig { pub eu: f32, pub ph: f32, pub ye: f32, pub re: f32, pub blue: f32, pub peak: f32, pub film: f32 }
pub const fn p(eu: f32, ph: f32) -> Pig { Pig { eu, ph, ye: 0.0, re: 0.0, blue: 0.0, peak: 470.0, film: 0.0 } }
pub const fn c(eu: f32, ph: f32, ye: f32, re: f32) -> Pig { Pig { ye, re, ..p(eu, ph) } }
pub const fn sky(eu: f32, blue: f32, peak: f32, ye: f32) -> Pig { Pig { blue, peak, ye, ..p(eu, 0.0) } }
pub const fn film(eu: f32, nm: f32) -> Pig { Pig { film: nm, ..p(eu, 0.0) } }
pub const WHITE: Pig = p(0.0, 0.0); pub const BLACK: Pig = p(26.0, 1.0);
impl Pig {
    pub fn mix(a: &Pig, b: &Pig, t: f32) -> Pig { if t <= 0.0 { return *a; } if t >= 1.0 { return *b; } let l = |x: f32, y: f32| x + (y - x) * t; Pig { eu: l(a.eu, b.eu), ph: l(a.ph, b.ph), ye: l(a.ye, b.ye), re: l(a.re, b.re), blue: l(a.blue, b.blue), peak: if t < 0.5 { a.peak } else { b.peak }, film: if t < 0.5 { a.film } else { b.film } } }
    /// How unlike two coats look, by the roots of their doses; under 0.2 they pass for one.
    pub fn apart(&self, o: &Pig) -> f32 { let d = |a: f32, b: f32| (a.sqrt() - b.sqrt()).abs(); d(self.eu, o.eu) + d(self.ph, o.ph) + d(self.ye, o.ye) + d(self.re, o.re) + (self.blue - o.blue).abs() + (self.film - o.film).abs() * 0.02 }
    pub fn unlike(&self, o: &Pig) -> bool { self.apart(o) > 0.2 }
    pub fn dose(&self, k: f32) -> Pig { Pig { eu: self.eu * k, ph: self.ph * k, ye: self.ye * k, re: self.re * k, ..*self } }
}
/// Black feathers with a faint gloss: `k` is the share of barbules that hold the layer (1 in `film`).
pub const fn gloss(eu: f32, nm: f32, k: f32) -> Pig { Pig { film: nm, blue: k, ..p(eu, 0.0) } }
