// source: planet-air phases.py and sky-light ice.rs, geometric optics through hexagonal ice prisms and horizontal plates.
use crate::door::Fault;
use crate::{base::*, phase::NT};

pub const PLATE_EL: usize = 360;
pub const PLATE_AZ: usize = 360;

pub struct PlateTable {
    pub data: Vec<B>,
}

fn pass(n_ice: f32, h: f32, d0: V, o: V, rough: f32, rng: &mut Rng) -> Option<V> {
    let face = |k: usize| -> (V, f32) {
        if k < 6 {
            let a = k as f32 * PI / 3.0;
            ([a.cos(), a.sin(), 0.0], 1.0)
        } else if k == 6 {
            ([0.0, 0.0, 1.0], h)
        } else {
            ([0.0, 0.0, -1.0], h)
        }
    };
    let (mut lo, mut hi, mut f) = (-1e9f32, 1e9f32, 9);
    for k in 0..8 {
        let (p, q) = face(k);
        let c = dot(p, d0);
        let m = q - dot(p, o);
        if c.abs() < 1e-9 {
            if m < 0.0 {
                return None;
            }
            continue;
        }
        let s = m / c;
        if c < 0.0 {
            if s > lo {
                lo = s;
                f = k
            }
        } else {
            hi = hi.min(s)
        }
    }
    if lo >= hi || f > 7 {
        return None;
    }
    let mut o = mad(o, d0, lo);
    let mut d = d0;
    let mut inside = false;
    for _ in 0..40 {
        let mut n = face(f).0;
        if rough > 0.0 {
            let (u, v) = around(n);
            let r = rough * (2.0 * rng.log()).sqrt();
            let (s, c) = (2.0 * PI * rng.u()).sin_cos();
            let m = unit(mad(mad(n, u, r * c), v, r * s));
            if dot(m, d) * dot(n, d) > 0.0 {
                n = m
            }
        }
        let c = dot(d, n);
        let ci = c.abs();
        let m = if c > 0.0 { n } else { mul(n, -1.0) };
        let eta = if inside { n_ice } else { 1.0 / n_ice };
        let s2 = eta * eta * (1.0 - ci * ci);
        let (mut r, mut ct) = (1.0, 0.0);
        if s2 < 1.0 {
            ct = (1.0 - s2).sqrt();
            let a = (eta * ci - ct) / (eta * ci + ct);
            let b = (ci - eta * ct) / (ci + eta * ct);
            r = 0.5 * (a * a + b * b)
        }
        if rng.u() < r {
            d = mad(d, m, -2.0 * ci)
        } else {
            d = mad(mul(d, eta), m, ct - eta * ci);
            inside = !inside
        }
        d = unit(d);
        if !inside {
            return Some(d);
        }
        let mut best = 1e9;
        let mut g = f;
        for k in 0..8 {
            if k == f {
                continue;
            }
            let (p, q) = face(k);
            let c = dot(p, d);
            if c > 1e-9 {
                let s = (q - dot(p, o)) / c;
                if s < best {
                    best = s;
                    g = k
                }
            }
        }
        if best > 1e8 {
            return None;
        }
        o = mad(o, d, best.max(0.0));
        f = g
    }
    None
}

pub fn make(lam: B, radius_rad: f32, n: usize) -> Result<Vec<f32>, Fault> {
    let mut p = vec![B0; NT];
    let nb = 720;
    // source: planet-air phases.py, smooth randomly-oriented hexagonal columns and plates (ratio 0.5 and 1.6).
    let kinds: [(f32, f32, f32); 2] = [
        (0.5, 0.0, 0.5),
        (1.6, 0.0, 0.5),
    ];
    let edge = |i: usize| PI * (i as f32 / nb as f32).powi(2);
    for b in 0..4 {
        let ni = 1.3031 + 0.00257 / (lam[b] * lam[b]);
        let mut h = vec![0f64; nb];
        for (h_, rough, w) in kinds {
            let mut a = vec![0f64; nb];
            let mut hits = 0f64;
            for t in 0..32 {
                let mut rng = Rng::new(t as u64 + 1, (h_ * 100.0) as u64);
                for _ in 0..n / 32 {
                    let c = 2.0 * rng.u() - 1.0;
                    let d = turn([0.0, 0.0, 1.0], c, 2.0 * PI * rng.u());
                    let (u, v) = around(d);
                    let big = (4.0 / 3.0 + h_ * h_).sqrt();
                    let r = big * rng.u().sqrt();
                    let (s, q) = (2.0 * PI * rng.u()).sin_cos();
                    let o = mad(mad(mul(d, -3.0 * big), u, r * q), v, r * s);
                    if let Some(e) = pass(ni, h_, d, o, rough, &mut rng) {
                        hits += 1.0;
                        let x = sub(e, d);
                        let th = 2.0 * (0.5 * dot(x, x).sqrt()).min(1.0).asin();
                        a[((th / PI).sqrt() * nb as f32).min(nb as f32 - 1.0) as usize] += 1.0
                    }
                }
            }
            if hits == 0. {
                return Err(Fault::InvalidRecord);
            }
            for i in 0..nb {
                h[i] += w as f64 * a[i] / hits
            }
        }
        let solid = |i: usize| {
            2.0 * PI as f64 * 2.0 * ((0.5 * edge(i + 1)).sin().powi(2) - (0.5 * edge(i)).sin().powi(2)) as f64
        };
        // source: planet-air phases.py, rays passing straight through parallel faces belong to the direct beam.
        let cut = (0..nb)
            .find(|i| edge(*i) > 0.6f32.to_radians())
            .ok_or(Fault::InvalidRecord)?;
        let mut wide: Vec<f64> = (0..nb)
            .map(|i| if i < cut { h[cut] / solid(cut) } else { h[i] / solid(i) } * 4.0 * PI as f64)
            .collect();
        let inner_end = (0..nb)
            .find(|i| edge(*i) > 20.5f32.to_radians())
            .unwrap_or(cut);
        for _ in 0..4 {
            let prev = wide.clone();
            for i in 1..inner_end.min(nb - 1) {
                wide[i] = 0.25 * prev[i - 1] + 0.5 * prev[i] + 0.25 * prev[i + 1];
            }
        }
        let hg = |g: f64, mu: f64| (1.0 - g * g) / (1.0 + g * g - 2.0 * g * mu).powf(1.5);
        let mut raw = vec![0f64; NT];
        for i in 0..NT {
            let t = PI * (i as f32 / (NT - 1) as f32).powi(2);
            let mut v = 0f64;
            let mut ws = 0f64;
            for k in 0..9 {
                let x = (k as f32 + 0.5) / 4.5 - 1.0;
                let w = (1.0 - x * x).sqrt() as f64;
                let a = (t + x * radius_rad).abs().min(PI);
                let q = ((a / PI).sqrt() * nb as f32 - 0.5).clamp(0.0, nb as f32 - 1.001);
                let j = q as usize;
                let f = (q - j as f32) as f64;
                v += w * (wide[j] * (1.0 - f) + wide[j + 1] * f);
                ws += w
            }
            let mu = (t as f64).cos();
            // source: planet-air view.rs, 50% rough/soft cirrus blended with 32% smooth random prisms and 18% horizontal plates.
            let soft = 0.8 * hg(0.75, mu) + 0.2 * hg(-0.2, mu);
            raw[i] = 0.61 * soft + 0.39 * (v / ws);
        }
        let mut norm = 0f64;
        for i in 1..NT {
            let t0 = PI as f64 * ((i - 1) as f64 / (NT - 1) as f64).powi(2);
            let t1 = PI as f64 * (i as f64 / (NT - 1) as f64).powi(2);
            norm += 0.25 * (raw[i - 1] + raw[i]) * (t0.cos() - t1.cos());
        }
        let inv = 1.0 / norm.max(1e-12);
        for i in 0..NT {
            p[i][b] = (raw[i] * inv) as f32;
        }
    }
    let mut v = vec![1f32; 4];
    for x in &p {
        v.extend(x)
    }
    Ok(v)
}

impl PlateTable {
    // source: planet-air phases.py (plate), hexagonal plates aspect 0.18 with 1.1 deg Gaussian tilt wobble (Tape 1994).
    pub fn build(lam: B, sun_el: f32, radius_rad: f32, n: usize) -> Self {
        let ratio = 0.18f32;
        let tilt = 1.1f32.to_radians();
        let big = (4.0 / 3.0 + ratio * ratio).sqrt();
        let mut data = vec![B0; PLATE_EL * PLATE_AZ];
        let om: Vec<f64> = (0..PLATE_EL)
            .map(|j| {
                let e0 = -0.5 * PI as f64 + (j as f64 / PLATE_EL as f64) * PI as f64;
                let e1 = -0.5 * PI as f64 + ((j + 1) as f64 / PLATE_EL as f64) * PI as f64;
                2.0 * (e1.sin() - e0.sin()) * (PI as f64 / PLATE_AZ as f64)
            })
            .collect();
        let i0 = ((sun_el / PI + 0.5) * PLATE_EL as f32) as i32;
        for b in 0..4 {
            let ni = 1.3031 + 0.00257 / (lam[b] * lam[b]);
            let mut sky = vec![0f64; PLATE_EL * PLATE_AZ];
            let mut hits = 0f64;
            let mut rng = Rng::new(77, (sun_el.to_bits() as u64) ^ 0x517c_c1b7);
            for _ in 0..n {
                let e = sun_el + radius_rad * (2.0 * rng.u() - 1.0) * 0.8;
                let d0 = [e.cos(), 0.0, -e.sin()];
                let r1 = (2.0 * rng.log()).sqrt();
                let (st, ct) = (2.0 * PI * rng.u()).sin_cos();
                let z = unit([tilt * r1 * ct, tilt * r1 * st, 1.0]);
                let phi = 2.0 * PI * rng.u();
                let x0 = [phi.cos(), phi.sin(), 0.0];
                let x = unit(mad(x0, z, -dot(x0, z)));
                let y = cross(z, x);
                let dc = [dot(d0, x), dot(d0, y), dot(d0, z)];
                let (u, v) = around(dc);
                let r = big * rng.u().sqrt();
                let (sf, cf) = (2.0 * PI * rng.u()).sin_cos();
                let o = mad(mad(mul(dc, -3.0 * big), u, r * cf), v, r * sf);
                if let Some(ec) = pass(ni, ratio, dc, o, 0.0, &mut rng) {
                    hits += 1.0;
                    let w = [
                        x[0] * ec[0] + y[0] * ec[1] + z[0] * ec[2],
                        x[1] * ec[0] + y[1] * ec[1] + z[1] * ec[2],
                        x[2] * ec[0] + y[2] * ec[1] + z[2] * ec[2],
                    ];
                    let el = (-w[2]).clamp(-1.0, 1.0).asin();
                    let da = w[1].abs().atan2(w[0]);
                    let je = (((el / PI + 0.5) * PLATE_EL as f32) as usize).min(PLATE_EL - 1);
                    let ia = ((da / PI * PLATE_AZ as f32) as usize).min(PLATE_AZ - 1);
                    sky[je * PLATE_AZ + ia] += 1.0;
                }
            }
            if hits <= 0.0 {
                continue;
            }
            for je in 0..PLATE_EL {
                let scale = 4.0 * PI as f64 / (hits * om[je].max(1e-12));
                for ia in 0..PLATE_AZ {
                    let near_sun = (je as i32 - i0).abs() <= 3 && ia <= 3;
                    data[je * PLATE_AZ + ia][b] = if near_sun { 0.0 } else { (sky[je * PLATE_AZ + ia] * scale) as f32 };
                }
            }
            for _ in 0..2 {
                for je in 0..PLATE_EL {
                    let row = je * PLATE_AZ;
                    let mut prev = data[row + 55][b];
                    for ia in 56..(PLATE_AZ - 1) {
                        let cur = data[row + ia][b];
                        let next = data[row + ia + 1][b];
                        data[row + ia][b] = 0.25 * prev + 0.5 * cur + 0.25 * next;
                        prev = cur;
                    }
                }
            }
        }
        Self { data }
    }

    #[inline]
    pub fn raw(&self) -> &[B] {
        &self.data
    }

    #[inline]
    pub fn at(&self, d: V, s: V) -> B {
        let ch = (1.0 - s[2] * s[2]).max(1e-12).sqrt();
        let l = (d[0] * d[0] + d[1] * d[1]).sqrt().max(1e-12);
        let da = (((d[0] * s[0] + d[1] * s[1]) / (l * ch)).clamp(-1.0, 1.0)).acos();
        let el = d[2].clamp(-1.0, 1.0).asin();
        let y = ((el / PI + 0.5) * PLATE_EL as f32 - 0.5).clamp(0.0, (PLATE_EL - 2) as f32);
        let x = (da / PI * PLATE_AZ as f32 - 0.5).clamp(0.0, (PLATE_AZ - 2) as f32);
        let (j, i) = (y as usize, x as usize);
        let (fy, fx) = (y - j as f32, x - i as f32);
        let a = blerp(self.data[j * PLATE_AZ + i], self.data[j * PLATE_AZ + i + 1], fx);
        let b = blerp(self.data[(j + 1) * PLATE_AZ + i], self.data[(j + 1) * PLATE_AZ + i + 1], fx);
        blerp(a, b, fy)
    }
}
