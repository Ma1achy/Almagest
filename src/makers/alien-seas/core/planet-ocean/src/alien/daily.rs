use crate::core::*;
#[derive(Clone, Copy, Debug)]
pub struct Daily {
    pub day: f32,
    pub noon: f32,
    pub k: f32,
    pub keep: f32,
    pub pace: f32,
    pub top: f32,
    pub deep: f32,
}
impl Daily {
    /// source: ESTIMATE, twilight 1e-5 over 18 deg (hour 0..24)
    pub fn above(&self, hour: f32) -> f32 {
        let h = self.noon * ((hour / 24.0 - 0.25) * std::f32::consts::TAU).sin();
        let deg = h.clamp(-1.0, 1.0).asin().to_degrees();
        (if deg > 0.0 { 1.6e-3 + 0.95 * h } else { 1.6e-3 * 10f32.powf(deg / 3.6) }).max(1e-8)
    }
    pub fn level(&self, hour: f32) -> f32 {
        ((self.above(hour) / self.keep).ln() / self.k).clamp(self.top, self.deep)
    }
    pub fn layer(&self, hour: f32) -> f32 {
        let dt = 1.0 / 12.0;
        let step = self.pace * self.day / 24.0 * dt;
        let from = 12.0 - 36.0;
        let n = ((hour - from) / dt).floor() as i32;
        let mut z = self.level(12.0);
        let mut last = z;
        for i in 1..=n + 1 {
            last = z;
            let want = self.level((from + i as f32 * dt).rem_euclid(24.0));
            z += (want - z).clamp(-step, step);
        }
        mix(last, z, ((hour - from) / dt).fract())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn d() -> Daily {
        Daily { day: 86400.0, noon: 0.9, k: 0.035, keep: 1e-6, pace: 0.06, top: 12.0, deep: 420.0 }
    }
    #[test]
    fn up_at_night_down_by_day() {
        let d = d();
        assert!(d.layer(12.0) > 300.0 && d.layer(0.0) < 40.0, "{} {}", d.layer(12.0), d.layer(0.0));
        assert!(d.layer(18.5) > d.layer(20.0));
    }
    #[test]
    fn never_faster_than_it_swims_and_no_jump_at_midnight() {
        let d = d();
        let mut a = d.layer(0.0);
        for i in 1..=2400 {
            let b = d.layer(i as f32 * 0.01);
            assert!((a - b).abs() <= 0.06 * 36.0 * 1.02 + 1e-3, "{i} {a} {b}");
            a = b;
        }
        assert!((d.layer(23.999) - d.layer(0.0)).abs() < 3.0);
    }
    #[test]
    fn clearer_water_deeper_day() {
        assert!(Daily { k: 0.06, ..d() }.layer(12.0) < d().layer(12.0) - 50.0);
    }
}
