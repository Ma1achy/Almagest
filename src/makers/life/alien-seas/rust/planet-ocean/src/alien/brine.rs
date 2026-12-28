use crate::{
    core::*,
    dive::{light::*, trace::*},
    tiles::Reader,
};
use planet_water::{mirror, noise::grad2, refract};
#[derive(Clone, Debug)]
pub struct Brine {
    pub level: f32,
    pub n: f32,
    pub murk: f32,
    pub seed: u32,
    pub t: f32,
}
#[cfg(test)]
impl Brine {
    fn slope(&self, x: f32, y: f32, fp: f32) -> [f32; 2] {
        let mut s = [0.0; 2];
        for (l, a, q) in [(3.1f32, 0.010f32, 1u32), (1.1, 0.010, 2), (0.42, 0.007, 3)] {
            let f = smooth(0.8, 0.3, fp / l);
            if f <= 0.0 {
                continue;
            }
            let c = 0.13 * (l * 1.56).sqrt() * self.t;
            let h = |a: f32, b: f32| grad2((a + c) / l, b / (l * 1.7), self.seed ^ q);
            let e = 0.1 * l;
            let m = h(x, y);
            s[0] += f * a * (h(x + e, y) - m) * 10.0;
            s[1] += f * a * (h(x, y + e) - m) * 10.0;
        }
        s
    }
    pub fn meet(&self, o: V3, d: V3, far: f32) -> Option<f32> {
        if o[2] <= self.level || d[2] > -1e-5 {
            return None;
        }
        let t = (self.level - o[2]) / d[2];
        if t < far {
            Some(t)
        } else {
            None
        }
    }
    #[allow(clippy::too_many_arguments)]
    pub fn look(
        &self,
        s: &Dive,
        rd: &mut Reader,
        p: V3,
        d: V3,
        px: f32,
        far: f32,
        seed: u32,
        level: u32,
    ) -> S {
        let fp = far * px / d[2].abs().max(0.05);
        let q = self.slope(p[0], p[1], fp);
        let n = unit([-q[0], -q[1], 1.0]);
        let c = (-dot(d, n)).max(0.004);
        let f = mirror(c, self.n);
        let z = (-p[2]).max(0.0);
        let all = |g: Got| sa(g.sharp, g.soft, 1.0);
        let m = unit(add(d, n, 2.0 * c));
        let m = if m[2] < 0.004 { unit([m[0], m[1], 0.004]) } else { m };
        let up = if level < 2 && f > 0.02 {
            all(s.water_ray(rd, add(p, [0.0, 0.0, 1.0], 0.004), m, px, far, seed ^ 0x77, level + 2))
        } else {
            s.lighting.field.radiance(z, mul(m, -1.0))
        };
        let r = refract(d, n, 1.0 / self.n).map(unit).unwrap_or(d);
        let g = s.water_ray(rd, add(p, [0.0, 0.0, -1.0], 0.004), r, px, far, seed ^ 0x99, level + 1);
        let k = exp(-self.murk * g.t);
        let mut e = s.lighting.field.on(z, [0.0, 0.0, 1.0]);
        if let Some(a) = &s.alien {
            e = sk(e, a.open(p));
            e = sa(e, a.alight(add(p, [0.0, 0.0, 1.0], 0.03), Some([0.0, 0.0, 1.0]), &s.water), 1.0);
        }
        for l in &s.lamps {
            let (x, w, _) = s.lamp_on(l, p);
            e = sa(e, x, w[2].max(0.0));
        }
        let veil = sat(0.5
            + 0.7 * grad2(p[0] / 2.3, p[1] / 1.4, self.seed ^ 9)
            + 0.3 * grad2(p[0] / 0.6, p[1] / 0.45, self.seed ^ 8));
        let below = sa(sk(all(g), k), e, (1.0 - k) * (0.09 + 0.08 * veil));
        each(|i| up[i] * f + below[i] * (1.0 - f))
    }
}
