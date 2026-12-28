use crate::{geometry::*, mesh::B5};
#[derive(Clone)]
pub struct Sky {
    pub sun: V,
    pub wide: f32,
    pub e: B5,
    cloud: f32,
    dim: f32,
    tr: B5,
    ta: B5,
    to: B5,
    ms: f32,
    white: B5,
    zen: B5,
    pub mist: f32,
    pub even: f32,
}
/// source: ESTIMATE, standard sea-level Rayleigh & ozone optical depth
const AIR: B5 = [0.525, 0.222, 0.105, 0.0600, 0.0166];
const OZONE: B5 = [0.0, 0.001, 0.027, 0.031, 0.0];
/// source: ESTIMATE, standard extraterrestrial solar spectrum (rel 540 nm)
const SUN: B5 = [0.57, 1.05, 1.0, 0.90, 0.52];
fn mass(z: f32) -> f32 {
    let h = z.clamp(-0.02, 1.0).asin().to_degrees().max(0.0);
    1.0 / (z.max(0.0) + 0.50572 * (h + 6.07995).powf(-1.6364))
}
impl Sky {
    pub fn new(el: f32, az: f32, haze: f32, cloud: f32, dim: f32) -> Sky {
        let (e, a) = (el.to_radians(), az.to_radians());
        let sun = V(a.sin() * e.cos(), a.cos() * e.cos(), e.sin());
        let mut ta = [0.0; 5];
        for b in 0..5 {
            ta[b] = haze * (crate::mesh::WAVES[b] / 550.0).powf(-1.2)
        }
        let mut s = Sky {
            sun,
            wide: 0.00465 + 0.02 * cloud * cloud,
            e: [0.0; 5],
            cloud,
            dim: 1.0,
            tr: AIR,
            ta,
            to: OZONE,
            ms: mass(sun.2),
            white: [1.0; 5],
            zen: [0.0; 5],
            mist: 0.0,
            even: 0.0,
        };
        let w = {
            let q = Sky {
                sun: V(0.0, 0.70711, 0.70711),
                ms: mass(0.70711),
                cloud: 0.0,
                ta: {
                    let mut t = [0.0; 5];
                    for b in 0..5 {
                        t[b] = 0.10 * (crate::mesh::WAVES[b] / 550.0).powf(-1.2)
                    }
                    t
                },
                ..s.clone()
            };
            let mut o = [0.0; 5];
            let k = q.level();
            for b in 0..5 {
                o[b] = (q.beam(b) * 0.70711 + k[b]) / 88_000.0
            }
            o
        };
        s.white = w;
        s.dim = dim;
        for b in 0..5 {
            s.e[b] = s.beam(b) / w[b] * dim * (1.0 - cloud).powf(1.5)
        }
        let k = Sky { cloud: 0.0, dim: 1.0, white: [1.0; 5], ..s.clone() }.level();
        for b in 0..5 {
            s.zen[b] = (k[b] + 0.75 * s.beam(b) * sun.2.max(0.0)) * 0.55 / PI * 9.0 / 7.0 / w[b]
        }
        s
    }
    fn beam(&self, b: usize) -> f32 {
        SUN[b] * 1.0 * (-(self.tr[b] + self.ta[b] + self.to[b]) * self.ms).exp()
    }
    fn level(&self) -> B5 {
        let mut o = [0.0; 5];
        let n = 24;
        for i in 0..n {
            let z = ((i as f32 + 0.5) / n as f32).sqrt();
            let r = (1.0 - z * z).sqrt();
            for j in 0..2 * n {
                let a = TAU * (j as f32 + 0.5) / (2 * n) as f32;
                for b in 0..5 {
                    o[b] += self.clear(V(r * a.cos(), r * a.sin(), z), b) * PI / (2 * n * n) as f32
                }
            }
        }
        o
    }
    /// source: ESTIMATE, single scattering + ~40% multiple at 450 nm
    fn clear(&self, d: V, b: usize) -> f32 {
        let c = d.dot(self.sun);
        let mv = mass(d.2.max(0.01));
        let t = self.tr[b] + self.ta[b];
        let pr = 3.0 / (16.0 * core::f32::consts::PI) * (1.0 + c * c);
        let g = 0.76f32;
        let pm = (1.0 - g * g) / (4.0 * core::f32::consts::PI * (1.0 + g * g - 2.0 * g * c).max(1e-4).powf(1.5));
        let x = mv - self.ms;
        let tt = t + self.to[b];
        let f =
            if (x * tt).abs() < 1e-3 { mv * tt * (-tt * mv).exp() } else { mv * ((-tt * self.ms).exp() - (-tt * mv).exp()) / x }
                / tt;
        SUN[b] * f * (self.tr[b] * pr + 0.92 * self.ta[b] * pm + 0.0795775 * t * (1.2 * self.tr[b] + 0.35 * self.ta[b]))
    }
    pub fn at(&self, d: V, b: usize) -> f32 {
        if self.even > 0.0 {
            return self.even;
        }
        let d = if d.2 < 0.01 { V(d.0, d.1, 0.01).unit() } else { d };
        let c = self.clear(d, b) / self.white[b];
        let o = self.zen[b] * (1.0 + 2.0 * d.2) / 3.0;
        let n = if self.cloud > 0.0 && self.cloud < 1.0 {
            let q = V(d.0 / (d.2 + 0.25), d.1 / (d.2 + 0.25), 3.0);
            smooth(0.15, -0.15, 0.5 - self.cloud - 0.9 * fbm(q * 1.4, 5))
        } else {
            self.cloud
        };
        mix(c, o * (1.0 - 0.45 * self.cloud), n) * self.dim + if self.dim < 0.01 { 1.7e-4 } else { 0.0 }
    } // source: ESTIMATE, ~1.7e-4 cd/m^2 night sky
}
