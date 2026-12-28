use crate::base::math::*;
pub const KNOTS: [f64; 8] = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6];
#[path = "../../../../../core/physics/light/planck.rs"]
mod planck;
pub use self::planck::per_m as planck;
pub use crate::constants::STEFAN_WM2_K4 as SIGMA;
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum BandKind {
    Visible,
    Near,
    Thermal,
}
#[derive(Clone, Copy)]
pub struct Band<const CRAFT: bool> {
    pub kind: BandKind,
    pub um: [f64; 3],
    pub unit: [f64; 3],
}
impl<const CRAFT: bool> Band<CRAFT> {
    pub fn new(kind: BandKind) -> Self {
        let um = match kind {
            BandKind::Visible => [0.61, 0.55, 0.465],
            BandKind::Near => [1.65, 0.85, 0.64],
            BandKind::Thermal => [12.0, 10.5, 8.5],
        };
        let unit =
            um.map(|l| if kind == BandKind::Thermal { 1.0 / planck(l, 300.0) } else { 133.0 / (planck(l, 5772.0) * SUN_SR) });
        Band { kind, um, unit }
    }
    pub fn body(&self, t: f64) -> V {
        let f = |i: usize| planck(self.um[i], t) * self.unit[i];
        v(f(0), f(1), f(2))
    }
    pub fn rho(&self, r: &[f64; 8]) -> V {
        let f = |i: usize| {
            let l = self.um[i];
            for k in 0..7 {
                if l <= KNOTS[k + 1] {
                    return mix(r[k], r[k + 1], clamp((l / KNOTS[k]).ln() / (KNOTS[k + 1] / KNOTS[k]).ln(), 0.0, 1.0));
                }
            }
            r[7]
        };
        v(f(0), f(1), f(2))
    }

    pub fn lamp(&self, klm: f64, t: f64) -> V {
        if !CRAFT && t >= 5500.0 && self.kind != BandKind::Visible {
            return self.body(t) * (klm / Self::new(BandKind::Visible).body(t).lum());
        }
        if self.kind != BandKind::Visible {
            if self.kind == BandKind::Near {
                return v(0.0, 0.0, klm);
            }
            return V::default();
        }
        let b = self.body(t);
        b * (klm / b.lum())
    }
}
pub const SUN_SR: f64 = 6.794e-5;

#[test]
fn radiance_per_metre_at_ten_micrometres() {
    // source: SI Planck radiance at 10 µm, 300 K in W/(m² sr m).
    assert!((planck(10.0, 300.0) - 9_924_033.3301).abs() < 0.0001);
    assert_eq!(SIGMA, crate::constants::STEFAN_WM2_K4);
}
