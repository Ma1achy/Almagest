// source: Cox & Munk 1954 slope variance; planet-air view.rs footprint-filtered waves and sky reflection
use crate::{base::*, look::Lit, truth::fresnel};

const NA: usize = 64;
const NE: usize = 24;

pub struct SkyDome {
    sky: Vec<B>,
}

impl SkyDome {
    pub fn build(lit: &Lit) -> Self {
        let mut sky = vec![B0; NA * NE];
        let origin = [0.0, 0.0, 0.005];
        for j in 0..NE {
            let v = j as f32 / (NE - 1) as f32;
            let el = v * v * (0.5 * PI) + 1e-4;
            let (se, ce) = el.sin_cos();
            for i in 0..NA {
                let az = i as f32 / NA as f32 * std::f32::consts::TAU;
                let (sa, ca) = az.sin_cos();
                let dir = [ce * ca, ce * sa, se];
                sky[j * NA + i] = lit.ray(origin, dir, 0.03, 0.5, 1).0;
            }
        }
        Self { sky }
    }

    #[inline]
    pub fn raw(&self) -> &[B] {
        &self.sky
    }

    #[inline]
    pub fn at(&self, dir: V) -> B {
        let el = dir[2].clamp(0.0, 1.0).asin();
        let az = dir[1].atan2(dir[0]).rem_euclid(std::f32::consts::TAU);
        let u = az / std::f32::consts::TAU * NA as f32;
        let f0 = u.floor();
        let i0 = (f0 as usize) % NA;
        let i1 = (i0 + 1) % NA;
        let fu = u - f0;
        let v = (el / (0.5 * PI)).clamp(0.0, 1.0).sqrt() * (NE - 1) as f32;
        let j0 = (v as usize).min(NE - 2);
        let j1 = j0 + 1;
        let fv = (v - j0 as f32).clamp(0.0, 1.0);
        let r0 = blerp(self.sky[j0 * NA + i0], self.sky[j0 * NA + i1], fu);
        let r1 = blerp(self.sky[j1 * NA + i0], self.sky[j1 * NA + i1], fu);
        blerp(r0, r1, fv)
    }
}

pub struct Waves {
    pub gx: f32,
    pub gy: f32,
    pub left: f32,
    pub v2: f32,
    pub cv: f32,
    pub east: V,
    pub north: V,
    pub ahead: V,
    pub side: V,
    pub nr: V,
}

#[inline]
fn wave_hash(mut x: u64) -> f64 {
    x = x.wrapping_add(0x9E37_79B9_7F4A_7C15);
    x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    ((x ^ (x >> 31)) >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
}

impl Waves {
    pub fn at(p: V, q0: V, d: V, n: V, foot: f32, waves: f32) -> Self {
        let v2 = waves + 2e-3;
        let v = mul(d, -1.0);
        let cv = dot(v, n).max(0.004);
        let (east, north) = around(n);
        let flat = mad(d, n, -dot(d, n));
        let ahead = if dot(flat, flat) > 1e-12 { unit(flat) } else { east };
        let side = cross(n, ahead);
        let (mut gx, mut gy, mut left) = (0.0f32, 0.0f32, v2);
        let foot_m = foot * 1e3;
        let fx = foot_m / cv;
        if fx < 1500.0 {
            let (wx, wy) = (q0[0] as f64 * 1e3, q0[1] as f64 * 1e3);
            let (ae, an) = (dot(ahead, east) as f64, dot(ahead, north) as f64);
            const W: usize = 26;
            let share = v2 * 0.75 / W as f32;
            for k in 0..W {
                let len = 90.0 * 0.82f64.powi(k as i32);
                let th = 0.35 + 2.2 * (wave_hash(k as u64 + 300) - 0.5) * (0.5 + k as f64 / W as f64);
                let (c, sn) = (th.cos(), th.sin());
                let along = (c * ae + sn * an).abs();
                let blur = (along * fx as f64).hypot((1.0 - along) * foot_m as f64) / len;
                let keep = (-(blur * 2.6).powi(2)).exp();
                if keep < 0.02 {
                    continue;
                }
                let group = 0.6 + 0.8 * wave_hash(k as u64 + 900);
                let ph = std::f64::consts::TAU
                    * ((wx * c + wy * sn) / len
                        + wave_hash(k as u64 + 100)
                        + 0.35 * crate::noise::noise([wx / len / 5.0 * group, wy / len / 5.0, k as f64], 77) as f64);
                let amp = (2.0 * share as f64).sqrt()
                    * (1.0 + 0.6 * crate::noise::noise([wx / 400.0, wy / 400.0, k as f64 * 3.0], 78) as f64);
                let sl = (amp * keep * (ph.cos() + 0.25 * (2.0 * ph).cos())) as f32;
                gx += sl * c as f32;
                gy += sl * sn as f32;
                left -= share * (keep * keep) as f32;
            }
        }
        let left = left.max(v2 * 0.12);
        let nr = unit(mad(mad(n, east, -gx), north, -gy));
        let _ = p;
        Self { gx, gy, left, v2, cv, east, north, ahead, side, nr }
    }

    #[inline]
    pub fn glitter(&self, v: V, s: V, n: V) -> f32 {
        let hv = unit([s[0] + v[0], s[1] + v[1], s[2] + v[2]]);
        let cb = dot(hv, n);
        let ci = dot(v, hv).max(0.0);
        let ms = dot(n, s);
        if ms <= -0.012 || cb <= 0.05 {
            return 0.0;
        }
        let sx = -dot(hv, self.east) / cb - self.gx;
        let sy = -dot(hv, self.north) / cb - self.gy;
        let tb = sx * sx + sy * sy;
        let pdf = ex(-tb / self.left) / (PI * self.left);
        let f = fresnel(ci);
        let hide = 1.0 / (1.0 + self.v2.sqrt() * 0.35 / self.cv + self.v2.sqrt() * 0.35 / ms.max(0.004));
        pdf * f * hide / (4.0 * self.cv * cb.powi(4))
    }

    pub fn reflect(&self, lit: &Lit, p1: V, d: V, n: V, jit: f32, deep: u32) -> (B, f32) {
        let v = mul(d, -1.0);
        let sig = (self.left * 0.5).sqrt();
        let dome = if n[2] > 0.999 { lit.sc.sea_dome.as_deref() } else { None };
        let mut back = B0;
        let mut ws = 0.0f32;
        let mut f_sum = 0.0f32;
        const QUADS: [(f32, f32); 3] = [(-1.732_050_8, 1.0 / 6.0), (0.0, 2.0 / 3.0), (1.732_050_8, 1.0 / 6.0)];
        for (a1, w1) in QUADS {
            for (a2, w2) in QUADS {
                let w = unit(mad(mad(self.nr, self.ahead, a1 * sig), self.side, a2 * sig));
                let co = dot(v, w);
                if co <= 0.001 {
                    continue;
                }
                let mut r = mad(d, w, 2.0 * co);
                if dot(r, n) < 0.004 {
                    r = unit(mad(r, n, 0.008 - 2.0 * dot(r, n)));
                }
                let f = fresnel(co);
                let wt = w1 * w2 * co;
                ws += wt;
                f_sum += wt * f;
                if let Some(dome) = dome {
                    badd(&mut back, dome.at(r), wt * f);
                }
            }
        }
        let inv_w = 1.0 / ws.max(1e-6);
        let f_mean = (f_sum * inv_w).clamp(0.0, 1.0);
        if dome.is_some() {
            return (bk(back, inv_w), f_mean);
        }
        if n[2] <= 0.999 {
            // source: planet-air view.rs, distant ocean sky reflection from local ambient sky irradiance.
            let mut amb = bk(lit.sc.night, PI);
            if let Some(a) = &lit.sc.sky.solved {
                for s in &lit.sc.suns {
                    badd(&mut amb, bmul(a.ground_sky(dot(n, s.d)), s.e), 1.0);
                }
            }
            let el = dot(v, n).clamp(0.0, 1.0);
            let k = (0.65 + 1.4 * (1.0 - el).powi(3)) / PI;
            return (bk(amb, f_mean * k), f_mean);
        }
        if deep > 0 {
            return (B0, f_mean);
        }
        let co = dot(v, self.nr).max(0.004);
        let mut r = mad(d, self.nr, 2.0 * co);
        if dot(r, n) < 0.004 {
            r = unit(mad(r, n, 0.008 - 2.0 * dot(r, n)));
        }
        let sky = lit.ray(p1, unit(r), 0.03, jit, 1).0;
        (bk(sky, f_mean), f_mean)
    }
}
