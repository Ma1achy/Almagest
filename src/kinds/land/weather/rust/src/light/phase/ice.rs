// source: sky-light ice.rs, hexagonal prisms and diffraction. Smooth share from Forster and Mayer 2022 (abstract).
use crate::door::Fault;
use crate::{base::*, phase::NT};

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
    let kinds: [(f32, f32, f32); 5] = [
        (2.5, 0.0, 0.16),
        (1.0, 0.0, 0.08),
        (0.25, 0.0, 0.13),
        (1.6, 0.12, 0.33),
        (0.35, 0.18, 0.30),
    ];
    let edge = |i: usize| PI * (i as f32 / nb as f32).powi(2);
    for b in 0..4 {
        let ni = 1.3031 + 0.00257 / (lam[b] * lam[b]);
        let mut h = vec![0f64; nb];
        for (h_, rough, w) in kinds {
            let mut a = vec![0f64; nb];
            let mut hits = 0f64;
            for t in 0..32 {
                let mut rng = Rng::new(t as u64 + 1, (b * 10) as u64 + (h_ * 100.0) as u64);
                for _ in 0..n / 32 {
                    let c = 2.0 * rng.u() - 1.0;
                    let d = turn([0.0, 0.0, 1.0], c, 2.0 * PI * rng.u());
                    let (u, v) = around(d);
                    let big = (4.0 / 3.0 + h_ * h_ as f32).sqrt();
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
        let cut = (0..nb)
            .find(|i| edge(*i) > 0.4f32.to_radians())
            .ok_or(Fault::InvalidRecord)?;
        let straight: f64 = h[..cut].iter().sum();
        let wide: Vec<f64> = (0..nb).map(|i| if i < cut { h[cut] / solid(cut) } else { h[i] / solid(i) } * 4.0 * PI as f64).collect();
        let size = 25.0f32;
        let lobe = |t: f32| {
            let x = 2.0 * PI * size / lam[b] * t;
            1.0 / (1.0 + (x / 1.9).powi(2)).powf(1.6)
        };
        let mut sum = 0f64;
        for i in 0..200_000 {
            let u = (i as f32 + 0.5) / 200_000.0;
            let t = PI * u * u;
            sum += (0.5 * t.sin() * lobe(t) * 2.0 * PI * u / 200_000.0) as f64
        }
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
            p[i][b] = (0.5 * v / ws + (0.5 + 0.5 * straight) * lobe(t) as f64 / sum) as f32
        }
    }

    let mut v = vec![1f32; 4];
    for x in &p {
        v.extend(x)
    }
    Ok(v)
}
