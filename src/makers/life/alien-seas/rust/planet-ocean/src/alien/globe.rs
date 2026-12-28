use super::world::*;
use crate::core::*;
use planet_water::{
    body_colour,
    noise::{floor, grad3, hash, unit as frac},
};
fn octaves(p: V3, l0: f32, n: usize, s: u32, fp: f32) -> f32 {
    let (mut l, mut a, mut r) = (l0, 1.0, 0.0);
    for i in 0..n {
        let f = smooth(0.7, 0.25, fp / l);
        if f <= 0.0 {
            break;
        }
        r += a * f * grad3(p[0] / l, p[1] / l, p[2] / l, s + i as u32);
        l *= 0.5;
        a *= 0.5;
    }
    r
}
pub fn moon_ground(p: V3, seed: u32, fp: f32) -> (f32, f32) {
    let mut h = 0.006 * octaves(p, 0.8, 6, seed, fp);
    let mut tone = 1.0;
    let sea = smooth(0.0, 0.42, octaves(p, 0.9, 8, seed ^ 91, fp) - 0.06);
    let mut l = 0.62f32;
    let mut k = 0;
    while l > 2.0 * fp && k < 14 {
        let q = mul(p, 1.0 / l);
        let b = [floor(q[0]), floor(q[1]), floor(q[2])];
        for z in -1..=1 {
            for y in -1..=1 {
                for x in -1..=1 {
                    let c = [b[0] + x, b[1] + y, b[2] + z];
                    let g = hash(c[0], c[1], c[2], seed ^ (300 + k));
                    let m = [
                        c[0] as f32 + frac(g),
                        c[1] as f32 + frac(g.rotate_left(9)),
                        c[2] as f32 + frac(g.rotate_left(18)),
                    ];
                    let r0 = dot(m, m).sqrt() * l;
                    if (r0 - 1.0).abs() > 0.5 * l {
                        continue;
                    }
                    let m = unit(m);
                    let a = frac(g.rotate_left(5));
                    let old = frac(g.rotate_left(13));
                    if sea > 0.5 && old > 0.25 {
                        continue;
                    }
                    let rad = l * (0.10 + 0.20 * a * a);
                    let v = add(p, m, -1.0);
                    let d = dot(v, v).sqrt() / rad
                        * (1.0 + 0.09 * grad3(v[0] / rad * 1.5, v[1] / rad * 1.5, v[2] / rad * 1.5, g));
                    if d > 9.0 {
                        continue;
                    }
                    let fresh = (1.0 - old).powi(2);
                    let deep = rad
                        * 0.22
                        * (0.15 + 0.85 * fresh.sqrt())
                        * if rad > 0.05 { 0.05 / rad } else { 1.0 }.max(0.25);
                    let bowl = if d < 1.0 {
                        let f = (d * d * 1.25 - 1.0).max(-0.80);
                        f + 0.25 * d.powi(6)
                    } else {
                        0.42 * d.powf(-3.4)
                    };
                    h += deep * bowl * if d < 1.0 { 1.0 } else { smooth(3.2, 1.0, d) }
                        + if d < 0.16 && rad > 0.03 { deep * 0.5 * (1.0 - d / 0.16) } else { 0.0 };
                    if old < 0.09 && d < 9.0 {
                        let (a0, a1) = super::mesh::basis(m);
                        let w = dot(v, a1).atan2(dot(v, a0));
                        let ray = (0.5
                            + 0.9 * grad3(w.cos() * 3.1, w.sin() * 3.1, g as f32 * 1e-7, g)
                            + 0.5 * grad3(w.cos() * 8.0, w.sin() * 8.0, 0.0, g))
                        .max(0.0);
                        tone += 0.55
                            * (1.0 - old / 0.09)
                            * if d < 1.1 { 1.0 } else { ray * (-(d - 1.1) * 0.42).exp() };
                    }
                }
            }
        }
        l *= 0.62;
        k += 1;
    }
    (
        h * (1.0 - 0.75 * sea),
        tone * mix(1.0, 0.52, sea) * (1.0 + 0.10 * octaves(p, 0.3, 5, seed ^ 7, fp)),
    )
}
/// source: Lommel-Seeliger law with opposition surge
pub fn moon_light(m: &Moon, seed: u32, p: V3, v: V3, s: V3, fp: f32) -> f32 {
    let (a, b) = super::mesh::basis(p);
    let e = (0.7 * fp).max(1e-4);
    let (h, tone) = moon_ground(p, seed, fp);
    let g = |d: V3| (moon_ground(unit(add(p, d, e)), seed, fp).0 - h) / e;
    let n = unit(add(add(p, a, -g(a)), b, -g(b)));
    let (i, o) = (dot(n, s), dot(n, v).max(0.02));
    if i <= 0.0 {
        return 0.0;
    }
    let ph = dot(s, v).clamp(-1.0, 1.0).acos();
    m.albedo * tone * 1.5 * i / (i + o) * (0.55 + 1.1 * (-ph / 0.75).exp()) / std::f32::consts::PI
        * smooth(-0.02, 0.05, dot(p, s))
}

#[derive(Clone, Debug)]
pub struct Hung {
    pub to: V3,
    pub half: f32,
    pub moon: Moon,
    pub seed: u32,
}
impl Hung {
    pub fn see(&self, d: V3, s: V3, px: f32) -> Option<f32> {
        let c = dot(d, self.to);
        if c < self.half.cos() {
            return None;
        }
        let x = unit(cross([0.12, 0.05, 1.0], self.to));
        let y = cross(self.to, x);
        let (u, v) = (dot(d, x) / self.half.sin(), dot(d, y) / self.half.sin());
        let r2 = u * u + v * v;
        if r2 >= 1.0 {
            return None;
        }
        let w = (1.0 - r2).sqrt();
        let p = unit(add(add(mul(x, u), y, v), self.to, -w));
        let b = |q: V3| [dot(q, x), dot(q, y), dot(q, self.to)];
        Some(moon_light(
            &self.moon,
            self.seed,
            b(p),
            b(mul(d, -1.0)),
            b(s),
            px / self.half / w.max(0.15),
        ))
    }
}

pub fn hung(w: &World, at: &[(f32, f32)]) -> Vec<Hung> {
    w.moons
        .iter()
        .zip(at)
        .enumerate()
        .map(|(i, (m, (a, e)))| {
            let (a, e) = (a.to_radians(), e.to_radians());
            Hung {
                to: [e.cos() * a.cos(), e.cos() * a.sin(), e.sin()],
                half: 0.5 * w.width(m),
                moon: m.clone(),
                seed: w.seed ^ (i as u32 * 131 + 9),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_full_moon_is_as_bright_as_ours() {
        let m = Moon { radius: 1.737e6, mass: 7e22, far: 3.844e8, at: 0.0, albedo: 0.12 };
        let h = Hung { to: [1.0, 0.0, 0.0], half: 0.0045, moon: m, seed: 4 };
        let mut s = 0.0;
        let n = 60;
        for j in 0..n {
            for i in 0..n {
                let (y, z) =
                    ((i as f32 + 0.5) / n as f32 * 2.0 - 1.0, (j as f32 + 0.5) / n as f32 * 2.0 - 1.0);
                if let Some(l) = h.see(unit([1.0, 0.0045 * y, 0.0045 * z]), unit([-1.0, 0.02, 0.0]), 1.5e-4) {
                    s += l * (0.009f32 / n as f32).powi(2);
                }
            }
        }
        assert!(s > 1.2e-6 && s < 5e-6, "over sunlight; measured 2.5e-6 at full: {s:e}");
    }
    #[test]
    fn the_dark_side_is_dark() {
        let m = world("earth").moons[0].clone();
        assert_eq!(moon_light(&m, 3, [0.0, 0.0, 1.0], [0.0, 0.0, 1.0], [0.0, 0.0, -1.0], 0.01), 0.0);
    }
}
