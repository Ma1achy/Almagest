/// Where the flow counts as steep: Montgomery and Buffington 1997 (limits recalled, see planet-rivers-sources.md).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Bed {
    Dune,
    PoolRiffle,
    Plane,
    StepPool,
    Cascade,
}
#[derive(Clone, Copy, Debug)]
pub struct Hydro {
    pub q: f32,
    pub slope: f32,
    pub d84: f32,
    pub g: f32,
    pub w: f32,
    pub d: f32,
    pub u: f32,
    pub drag: f32,
    pub fr: f32,
    pub bed: Bed,
}
/// Mean speed over drag speed (Ferguson 2007): deep smooth streams and shallow ones among boulders by one rule.
pub fn ferguson(x: f32) -> f32 {
    let (a, b) = (6.5f32, 2.5f32);
    a * b * x / (a * a + b * b * x.max(1e-6).powf(5.0 / 3.0)).sqrt()
}
pub fn speed(d: f32, slope: f32, d84: f32, g: f32) -> f32 {
    (g * d * slope).sqrt() * ferguson(d / d84)
}
/// source: Leopold & Maddock 1953, Parker et al. 2007
pub fn width(q: f32, g: f32) -> f32 {
    4.0 * q.sqrt() * (g / 9.81).powf(-0.23)
}
impl Hydro {
    pub fn new(q: f32, slope: f32, d84: f32, g: f32) -> Hydro {
        Self::wide(q, slope, d84, g, width(q, g))
    }
    pub fn wide(q: f32, slope: f32, d84: f32, g: f32, w: f32) -> Hydro {
        let s = slope.max(1e-6);
        let (mut a, mut b) = (1e-4f32, 60.0f32);
        for _ in 0..50 {
            let m = 0.5 * (a + b);
            if w * m * speed(m, s, d84, g) < q {
                a = m
            } else {
                b = m
            }
        }
        let d = 0.5 * (a + b);
        let u = q / (w * d);
        Hydro {
            q,
            slope: s,
            d84,
            g,
            w,
            d,
            u,
            drag: (g * d * s).sqrt(),
            fr: u / (g * d).sqrt(),
            bed: if s > 0.065 {
                Bed::Cascade
            } else if s > 0.03 {
                Bed::StepPool
            } else if s > 0.015 {
                Bed::Plane
            } else if d84 > 0.004 {
                Bed::PoolRiffle
            } else {
                Bed::Dune
            },
        }
    }
    /// source: Shields criterion (0.045)
    pub fn moves(&self, excess: f32) -> f32 {
        self.d * self.slope / (0.045 * excess)
    }
    /// Does it braid? Slope over the limit S = 0.012 Q^-0.44 (Leopold and Wolman 1957, recalled).
    pub fn braids(&self) -> bool {
        self.slope > 0.012 * self.q.powf(-0.44)
    }
}

#[inline]
pub fn rate2(k: f32, h: f32, g: f32, tension: f32) -> f32 {
    (g * k + tension * k * k * k) * (k * h).min(20.0).tanh()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn water_is_kept() {
        for q in [0.05, 1.0, 30.0, 900.0] {
            for s in [2e-4, 0.004, 0.05] {
                let h = Hydro::new(q, s, 0.08, 9.81);
                assert!((h.w * h.d * h.u / q - 1.0).abs() < 1e-3);
            }
        }
    }
    #[test]
    fn depth_grows_near_the_measured_power() {
        let a = Hydro::new(1.0, 0.002, 0.05, 9.81);
        let b = Hydro::new(1000.0, 0.002, 0.05, 9.81);
        let p = (b.d / a.d).log10() / 3.0;
        assert!(p > 0.2 && p < 0.45, "{p}");
    }
    #[test]
    fn weak_gravity_is_wide_and_slow() {
        let e = Hydro::new(50.0, 0.002, 0.05, 9.81);
        let t = Hydro::new(50.0, 0.002, 0.05, 1.35);
        assert!(t.w > 1.4 * e.w && t.u < e.u);
    }
    #[test]
    fn slowest_ripple() {
        let mut m = 9f32;
        for i in 1..4000 {
            let k = i as f32;
            m = m.min((rate2(k, 1.0, 9.81, 7.4e-5)).sqrt() / k);
        }
        assert!((m - 0.232).abs() < 0.004, "{m}");
    }
}
