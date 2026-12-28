use crate::{air::*, core::*};
pub struct Sky {
    pub air: Air,
    pub sun: V3,
    pub disc: f32,
    lv: Vec<(usize, usize, Vec<[f32; 4]>)>,
    pub e: V3,
    pub amb: V3,
    base: f32,
    pub through: f32,
    pub gain: f32,
    pub haze: V3,
    pub lid: f32,
    pub tint: V3,
    shift: [f32; 2],
    pub night: bool,
    pub moons: Vec<crate::alien::globe::Hung>,
}
const DW: usize = 2048;
const DH: usize = 512;
pub struct SkySpec {
    pub air: AirSpec,
    pub el: f32,
    pub az: f32,
    pub faces: String,
    pub bearing: f32,
    pub base: f32,
    pub range: f32,
    pub lid: f32,
    pub gain: f32,
    pub mirror: bool,
    pub moons: Vec<crate::alien::globe::Hung>,
}
impl Sky {
    pub fn new(s: &SkySpec) -> Sky {
        let (e, a) = (s.el.to_radians(), s.az.to_radians());
        let sun = [e.cos() * a.cos(), e.cos() * a.sin(), e.sin()];
        let air = Air::new(s.air.clone(), sun);
        let k = 3.912 / (s.range * 1000.0);
        let mut t = Sky {
            sun,
            disc: 0.00465,
            lv: vec![],
            e: air.e,
            amb: air.sky,
            base: s.base,
            through: 1.0,
            gain: s.gain,
            haze: [k * 0.88, k, k * 1.22],
            lid: s.lid,
            tint: planet_water::body_colour(s.air.star, 5778.0),
            shift: [0.0; 2],
            air,
            night: s.gain < 0.01,
            moons: s.moons.clone(),
        };
        let _ = s.mirror;
        let mut d = vec![[0f32; 4]; DW * DH];
        {
            let q = &t;
            par(&mut d, DW, |j, r| {
                let el = Self::el((j as f32 + 0.5) / DH as f32);
                for (i, o) in r.iter_mut().enumerate() {
                    let a = std::f32::consts::TAU * (i as f32 + 0.5) / DW as f32;
                    *o = q.ray([el.cos() * a.cos(), el.cos() * a.sin(), el.sin()]);
                }
            });
        }
        let mut am = [0f32; 3];
        for j in 0..DH {
            let (a, b) = (Self::el(j as f32 / DH as f32), Self::el((j + 1) as f32 / DH as f32));
            let k = (b.sin().powi(2) - a.sin().powi(2)) * std::f32::consts::PI / DW as f32;
            for i in 0..DW {
                let c = d[j * DW + i];
                am = add(am, [c[0], c[1], c[2]], k);
            }
        }
        t.amb = am;
        let (mut w, mut h) = (DW, DH);
        loop {
            let (m, n) = (w / 2, h / 2);
            let b = if h > 8 {
                (0..m * n)
                    .map(|q| {
                        let (i, j) = (q % m * 2, q / m * 2);
                        let mut r = [0.0; 4];
                        for c in 0..4 {
                            r[c] = 0.25
                                * (d[j * w + i][c]
                                    + d[j * w + i + 1][c]
                                    + d[(j + 1) * w + i][c]
                                    + d[(j + 1) * w + i + 1][c]);
                        }
                        r
                    })
                    .collect()
            } else {
                vec![]
            };
            t.lv.push((w, h, d));
            if h <= 8 {
                break;
            }
            d = b;
            w = m;
            h = n;
        }
        let mut m = 0.0;
        for j in 0..24 {
            for i in 0..24 {
                m += t.shade((i as f32 - 11.5) * 500.0, (j as f32 - 11.5) * 500.0);
            }
        }
        t.through = m / 576.0;
        if std::env::var("LOG").is_ok() {
            eprintln!("  star through cloud: mean {:.2}, here {:.2}", t.through, t.shade(0.0, 0.0));
        }
        t
    }

    fn el(v: f32) -> f32 {
        v * v * std::f32::consts::FRAC_PI_2
    }
    fn ray(&self, d: V3) -> [f32; 4] {
        let d = if d[2] < 0.0045 { unit([d[0], d[1], 0.0045]) } else { d };
        let mut r = {
            let (l, _) = self.air.segment(2.0, d, 1e9, 32);
            [l[0], l[1], l[2], 1.0]
        };
        for m in &self.moons {
            if let Some(l) = m.see(d, self.sun, 2e-4) {
                let up = d[2].max(0.02);
                for c in 0..3 {
                    r[c] += l * r[3] * [1.04, 1.0, 0.92][c] * (-[0.06, 0.11, 0.24][c] / up).exp();
                }
            }
        }
        if self.lid > 0.0 {
            let t = (-self.lid / d[2].max(0.05)).exp();
            let down = 1.0 / (1.0 + 0.11 * self.lid);
            let e = add(mul(self.air.e, self.sun[2].max(0.0)), self.air.sky, 1.0);
            for c in 0..3 {
                r[c] = r[c] * t
                    + (1.0 - t) * e[c] * down * (1.0 + 2.0 * d[2]) * 3.0 / 7.0 / std::f32::consts::PI;
            }
            r[3] *= t;
        }
        r
    }
    #[inline]
    pub fn dome(&self, d: V3, wid: f32) -> V3 {
        let r = self.dome4(d, wid);
        [r[0], r[1], r[2]]
    }
    pub fn dome4(&self, d: V3, wid: f32) -> [f32; 4] {
        let hz = d[0].hypot(d[1]);
        let v = (d[2].max(0.0).atan2(hz) / std::f32::consts::FRAC_PI_2).sqrt();
        let a = d[1].atan2(d[0]) / std::f32::consts::TAU + 1.0;
        let tx = (std::f32::consts::TAU * hz / DW as f32).max(std::f32::consts::PI * v.max(0.05) / DH as f32);
        let lod = (wid / tx).max(1.0).log2().min(self.lv.len() as f32 - 1.001);
        let l0 = lod as usize;
        let f = lod - l0 as f32;
        let mut r = [0.0; 4];
        for z in 0..2 {
            let k = if z == 0 { 1.0 - f } else { f };
            if k <= 0.0 {
                continue;
            }
            let (w, h, q) = &self.lv[l0 + z];
            let (w, h) = (*w, *h);
            let px = a * w as f32 - 0.5;
            let py = (v * h as f32 - 0.5).clamp(0.0, h as f32 - 1.001);
            let i = px as usize;
            let j = py as usize;
            let (p, s) = (px - i as f32, py - j as f32);
            let (i0, i1) = (i % w, (i + 1) % w);
            let (a, b, c, e) = (&q[j * w + i0], &q[j * w + i1], &q[(j + 1) * w + i0], &q[(j + 1) * w + i1]);
            for t in 0..4 {
                r[t] += k * ((a[t] * (1.0 - p) + b[t] * p) * (1.0 - s) + (c[t] * (1.0 - p) + e[t] * p) * s);
            }
        }
        r
    }
    pub fn view(&self, d: V3) -> V3 {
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
    #[inline]
    pub fn shade(&self, _x: f32, _y: f32) -> f32 {
        if self.lid > 0.0 {
            (-self.lid / self.sun[2].max(0.05)).exp()
        } else {
            1.0
        }
    }
    pub fn veil(&self, z: f32, d: V3, t: f32) -> (V3, V3) {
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
