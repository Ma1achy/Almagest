use crate::core::*;
pub use sea::sky::{Sky, SkySpec};

pub trait AboveWater {
    fn view(&self, d: V3) -> V3;
    fn veil(&self, z: f32, d: V3, t: f32) -> (V3, V3);
}
impl AboveWater for Sky {
    fn view(&self, d: V3) -> V3 {
        let mut r = self.ray(d);
        if d[2] < 0.022 {
            let q = self.dome4(d, 0.03);
            let k = smooth(0.022, 0.008, d[2]);
            for c in 0..4 {
                r[c] = mix(r[c], q[c], k);
            }
        }
        let mut c = [r[0], r[1], r[2]];
        let s = dot(d, self.sun).clamp(-1.0, 1.0).acos();
        if s < self.disc {
            let k = r[3] / (std::f32::consts::PI * self.disc * self.disc)
                * (1.0 - 0.6 * (1.0 - (1.0 - (s / self.disc).powi(2)).max(0.0).sqrt()));
            c = add(c, self.air.e, k);
        }
        c
    }
    fn veil(&self, z: f32, d: V3, t: f32) -> (V3, V3) {
        if z > 2e4 {
            let (l, tr) = self.air.segment(z, d, t, 12);
            return (mul(l, 0.35 + 0.65 * self.through), tr);
        }
        let mut l = [0.0; 3];
        let mut tr = [0.0; 3];
        let h = unit([d[0], d[1], 0.012]);
        let g = self.dome(h, if z > 200.0 { 0.35 } else { 0.08 });
        let thin = |h: f32| if z < 20.0 { 1.0 } else { h / z * (1.0 - (-z / h).exp()) };
        let k = 0.7 * thin(1500.0) + 0.3 * thin(8000.0);
        for c in 0..3 {
            tr[c] = (-self.haze[c] * t * k).exp();
            l[c] = g[c] * (1.0 - tr[c]);
        }
        (l, tr)
    }
}
