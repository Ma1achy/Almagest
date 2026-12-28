use crate::{core::*, sky::*};
use planet_water::noise::grad3;
use std::f32::consts::{PI, TAU};
#[derive(Clone, Copy, Debug)]
pub struct Weather {
    pub cover: f32,
    pub base: f32,
    pub top: f32,
    pub thick: f32,
    pub scale: f32,
    pub seed: u32,
    pub range: f32,
}
pub struct Heaven {
    w: usize,
    h: usize,
    d: Vec<[f32; 4]>,
    small: (usize, usize, Vec<[f32; 4]>),
    pub shade: Page<1>,
    k: Weather,
    pub shift: [f32; 2],
    pub amb: V3,
}
impl Weather {
    fn d(&self, p: V3, fine: bool) -> f32 {
        let u = (p[2] - self.base) / (self.top - self.base);
        if !(0.0..1.0).contains(&u) {
            return 0.0;
        }
        let l = self.scale;
        let s = self.seed;
        let n = |k: f32, q: u32| grad3(p[0] / l * k, p[1] / l * k, p[2] / l * k * 1.25, s + q);
        let big = 1.15 * n(0.45, 1) + 0.75 * n(1.0, 2) + 0.42 * n(2.1, 3);
        let b = big + self.cover - 0.95 * u.powf(1.6) - 0.9 * (1.0 - smooth(0.0, 0.10, u));
        if b < -0.12 {
            return 0.0;
        }
        let e = if fine {
            0.30 * n(4.6, 4).abs() + 0.17 * n(10.0, 5).abs() + 0.09 * n(23.0, 6).abs()
        } else {
            0.16
        };
        self.thick * smooth(0.02, 0.30, b - e + 0.10)
    }
    fn sunward(&self, p: V3, sun: V3, first: f32) -> f32 {
        let mut t = 0.0;
        let mut s = first;
        let mut a = 0.0;
        for _ in 0..6 {
            a += s * self.d(add(p, sun, t + 0.5 * s), false);
            t += s;
            s *= 1.75;
        }
        a
    }
}
fn hg(c: f32, g: f32) -> f32 {
    (1.0 - g * g) / (4.0 * PI * (1.0 + g * g - 2.0 * g * c).powf(1.5))
}
impl Heaven {
    pub fn new(sky: &Sky, k: Weather, size: f32) -> Heaven {
        let (w, h) = ((2400.0 * size) as usize, (640.0 * size) as usize);
        let sun = sky.sun;
        let mut shift = [0.0f32; 2];
        if k.cover > -0.45 {
            let mut best = 1e9;
            for i in 0..220 {
                let a = i as f32 * 2.4;
                let r = 420.0 * (i as f32).sqrt();
                let q = [r * a.cos(), r * a.sin()];
                let mut m = 0.0;
                for (x, y) in [(0.0, 0.0), (180.0, 0.0), (-180.0, 0.0), (0.0, 180.0), (0.0, -180.0)] {
                    m += Self::over(&k, [q[0] + x, q[1] + y], sun);
                }
                if m < best {
                    best = m;
                    shift = q;
                }
            }
        }
        let mut d = vec![[0f32; 4]; w * h];
        par(&mut d, w, |j, row| {
            let el = ((j as f32 + 0.5) / h as f32).powi(2) * 0.5 * PI;
            for (i, o) in row.iter_mut().enumerate() {
                let a = TAU * (i as f32 + 0.5) / w as f32;
                let v = [el.cos() * a.cos(), el.cos() * a.sin(), el.sin()];
                let back = sky.dome(v, 0.0);
                let (l, t) = Self::march(
                    &k,
                    sky,
                    shift,
                    v,
                    planet_water::noise::unit(planet_water::noise::hash(i as i32, j as i32, 1, 8)),
                );
                *o = [back[0] * t + l[0], back[1] * t + l[1], back[2] * t + l[2], t];
            }
        });
        let (sw, sh) = (w / 16, h / 16);
        let small: Vec<[f32; 4]> = (0..sw * sh)
            .map(|q| {
                let (i, j) = (q % sw * 16, q / sw * 16);
                let mut r = [0.0; 4];
                for b in 0..16 {
                    for a in 0..16 {
                        let c = d[(j + b) * w + i + a];
                        for z in 0..4 {
                            r[z] += c[z] / 256.0;
                        }
                    }
                }
                r
            })
            .collect();
        let mut amb = [0f32; 3];
        for j in 0..sh {
            let (a, b) =
                ((j as f32 / sh as f32).powi(2) * 0.5 * PI, ((j + 1) as f32 / sh as f32).powi(2) * 0.5 * PI);
            let m = (b.sin().powi(2) - a.sin().powi(2)) * PI / sw as f32;
            for i in 0..sw {
                let c = small[j * sw + i];
                amb = add(amb, [c[0], c[1], c[2]], m);
            }
        }
        let mut shade: Page<1> = Page::new(192, 0.0, 0.0, 5200.0);
        let q = shade.clone();
        par(&mut shade.d, 192, |j, row| {
            for (i, o) in row.iter_mut().enumerate() {
                let (x, y) = q.place(i, j);
                o[0] = (-Self::over(&k, [x + shift[0], y + shift[1]], sun)).exp();
            }
        });
        Heaven { w, h, d, small: (sw, sh, small), shade, k, shift, amb }
    }
    fn over(k: &Weather, q: [f32; 2], sun: V3) -> f32 {
        if k.cover < -0.45 {
            return 0.0;
        }
        let s = sun[2].max(0.05);
        let n = 14;
        let dz = (k.top - k.base) / n as f32;
        (0..n)
            .map(|i| {
                let z = k.base + (i as f32 + 0.5) * dz;
                k.d([q[0] + sun[0] / s * z, q[1] + sun[1] / s * z, z], false) * dz / s
            })
            .sum()
    }
    fn march(k: &Weather, sky: &Sky, sh: [f32; 2], v: V3, jit: f32) -> (V3, f32) {
        if k.cover < -0.45 || v[2] < 0.012 {
            return ([0.0; 3], 1.0);
        }
        let (t0, t1) = (k.base / v[2], (k.top / v[2]).min(k.base / v[2] + 14000.0));
        let n = 56;
        let dt = (t1 - t0) / n as f32;
        let j = jit.fract();
        let mut l = [0f32; 3];
        let mut tr = 1f32;
        let c = dot(v, sky.sun);
        let far = (-(t0) / (k.range * 1000.0 * 0.9)).exp();
        let am = mul(sky.amb, 1.0 / PI);
        for i in 0..n {
            let t = t0 + (i as f32 + j) * dt;
            let p = [sh[0] + v[0] * t, sh[1] + v[1] * t, v[2] * t];
            let s = k.d(p, true);
            if s <= 0.0 {
                continue;
            }
            let a = k.sunward(p, sky.sun, 45.0);
            let mut ph = 0.0;
            for (g, m, e) in [(0.80f32, 0.75f32, 1.0f32), (0.35, 0.55, 0.32), (0.0, 0.42, 0.10)] {
                ph += m * hg(c, g) * (-a * e).exp();
            }
            let u = ((p[2] - k.base) / (k.top - k.base)).clamp(0.0, 1.0);
            let x = (-s * dt).exp();
            for z in 0..3 {
                l[z] += tr * (1.0 - x) * (sky.e[z] * ph * 1.35 + am[z] * (0.32 + 0.55 * u));
            }
            tr *= x;
            if tr < 0.01 {
                tr = 0.0;
                break;
            }
        }
        let h = sky.dome(unit([v[0], v[1], v[2].min(0.05)]), 0.06);
        let hidden = (1.0 - tr) * (1.0 - far);
        (add(mul(l, far), h, hidden), tr)
    }
    pub fn look(&self, d: V3, wide: f32) -> [f32; 4] {
        let (w, h, m) =
            if wide > 0.03 { (self.small.0, self.small.1, &self.small.2) } else { (self.w, self.h, &self.d) };
        let v = (d[2].max(0.0).atan2(d[0].hypot(d[1])) / (0.5 * PI)).sqrt();
        let x = (d[1].atan2(d[0]) / TAU + 1.0) * w as f32 - 0.5;
        let y = (v * h as f32 - 0.5).clamp(0.0, h as f32 - 1.001);
        let (i, j) = (x as usize, y as usize);
        let (p, q) = (x - i as f32, y - j as f32);
        let g = |i: usize, j: usize| m[j * w + i % w];
        let (a, b, c, e) = (g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1));
        let mut r = [0.0; 4];
        for z in 0..4 {
            r[z] = (a[z] * (1.0 - p) + b[z] * p) * (1.0 - q) + (c[z] * (1.0 - p) + e[z] * p) * q;
        }
        r
    }
    pub fn sunlit(&self, x: f32, y: f32) -> f32 {
        let e = self.shade.edge(x, y);
        if e < 0.98 {
            self.shade.read(x, y)[0]
        } else {
            let n = self.shade.d.len();
            self.shade.d[((x.abs() * 7.0 + y.abs() * 3.0) as usize) % n][0]
        }
    }
    pub fn weather(&self) -> Weather {
        self.k
    }
}
