//! source: cloud/motion 7c264ed69, cloud/creature-generator 78a814fab
pub mod walk {
    use crate::go::m::*;
    #[derive(Clone, Copy, Debug)]
    pub struct Gait {
        pub fr: f64,
        pub stride: f64,
        pub duty: f64,
        pub run: f64,
        pub gallop: f64,
    }
    /// Stride over hip height 2.4 Fr^0.34 and duty 0.52 Fr^-0.14 at a walk: Alexander and Jayes 1983 (PRIOR, as used in animals.md; mean of fore and hind). Above the
    /// change to a run the foot stays down for less than half the stride, and never longer than the leg can follow it.
    pub fn gait(v: f64, h: f64, g: f64, gallops: bool) -> Gait {
        let fr = (v * v / (g * h)).max(1e-6);
        let run = smooth(0.38, 0.72, fr);
        let gallop = if gallops { smooth(2.0, 3.0, fr) } else { 0.0 };
        let stride = 2.4 * h * fr.powf(0.34).max(0.14) * (1.0 + 0.10 * gallop);
        let duty = mix((0.52 * fr.powf(-0.14)).min(0.78), 0.48 * fr.powf(-0.24), run);
        Gait { fr, stride, duty: duty.min(1.22 * h / stride).max(0.12), run, gallop }
    }
    /// Share of a stride by which each leg lags the last left leg. The wave runs from back to front and each leg waits for the one behind it: lag = 1 - duty
    /// (Wilson 1966), which gives the ripple of a slow beetle and the tripod of a fast one. Two pairs walk at a quarter and trot at a half; a gallop pairs the hind and the fore feet.
    pub fn lag(pair: usize, pairs: usize, side: f64, k: &Gait) -> f64 {
        let half = if side > 0.0 { 0.0 } else { 0.5 };
        if pairs == 1 {
            return half;
        }
        if pairs == 2 {
            let along = pair as f64 * mix(0.22, 0.5, k.run);
            let g = if pair == 0 {
                if side > 0.0 {
                    0.0
                } else {
                    0.10
                }
            } else if side > 0.0 {
                0.52
            } else {
                0.62
            };
            let w = -(along + half);
            return if k.gallop > 0.5 { -g } else { w };
        }
        let l = (1.0 - k.duty).clamp(0.12, 0.5);
        -(pair as f64 * l + half)
    }
    /// source: Alexander (ESTIMATE), Geyer et al. 2006 (s 0..1)
    pub fn push(s: f64, run: f64) -> f64 {
        if s <= 0.0 || s >= 1.0 {
            return 0.0;
        }
        let q = mix(0.38, -0.06, run);
        ((PI * s).sin() + q * (3.0 * PI * s).sin()).max(0.0) / (2.0 / PI * (1.0 + q / 3.0))
    }
}
pub mod fly {
    #[derive(Clone, Copy, Debug)]
    pub struct Flier {
        pub mass: f64,
        pub span: f64,
        pub area: f64,
        pub leg: f64,
        pub glide: f64,
        pub bounds: bool,
        pub soft: f64,
        pub skin: bool,
    }
    #[derive(Clone, Copy, Debug)]
    pub struct Air {
        pub g: f64,
        pub rho: f64,
    }
    impl Flier {
        pub fn beat(&self, a: Air) -> f64 {
            self.mass.powf(0.375) * a.g.sqrt() * self.span.powf(-23.0 / 24.0) * self.area.powf(-1.0 / 3.0) * a.rho.powf(-0.375)
        }
        pub fn cruise(&self, a: Air) -> f64 {
            (2.0 * self.mass * a.g / (a.rho * self.area * 0.7)).sqrt()
        }
        /// source: ESTIMATE, birds.md 67 * span^-0.24 deg (rad)
        pub fn stroke(&self) -> f64 {
            (67.0 * self.span.powf(-0.24)).min(130.0).to_radians()
        }
    }
}
pub mod swim {
    use crate::go::m::*;
    pub fn line(x: f64, phase: f64, power: f64, turn: f64, eel: f64) -> f64 {
        let a = mix(0.02 - 0.0825 * x + 0.1625 * x * x, 0.02 + 0.08 * x, eel);
        power * a * (TAU * (x * mix(0.95, 1.6, eel) - phase)).sin()
            + turn * 0.5 * (x - 0.35).powi(2) * if x > 0.35 { 1.0 } else { 0.6 }
    }
}
