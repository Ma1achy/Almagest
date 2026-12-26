//! cloud/early-universe glow_view.py, by line: a block of the web's gas round a source, and how far its light has cleared the gas in every direction. The page's shader marches it (first-gas.wgsl); `march` is the same in numbers.
use crate::fft::{fast_len, Volume};
use crate::noise::{fbm, ridge};
use std::f64::consts::PI;

pub const ALPHA_B: f64 = 1.43e-13;

/// scipy's gaussian_filter, edges mirrored about the half point ("reflect"), four widths of reach.
pub fn blur(g: &mut Vec<f32>, n: usize, sigma: f64) {
    let r = (4.0 * sigma + 0.5) as i64;
    let w: Vec<f64> = (-r..=r).map(|x| (-0.5 * (x as f64 / sigma).powi(2)).exp()).collect();
    let sum: f64 = w.iter().sum();
    let mut row = vec![0f64; n];
    for axis in 0..3 {
        let stride = [n * n, n, 1][axis];
        for a in 0..n { for b in 0..n {
            let o = match axis { 0 => a * n + b, 1 => a * n * n + b, _ => (a * n + b) * n };
            for (i, v) in row.iter_mut().enumerate() { *v = g[o + i * stride] as f64; }
            for i in 0..n {
                let mut t = 0.0;
                for (k, w) in w.iter().enumerate() { let mut q = i as i64 + k as i64 - r; if q < 0 { q = -1 - q; } if q >= n as i64 { q = 2 * n as i64 - 1 - q; } t += w * row[q as usize]; }
                g[o + i * stride] = (t / sum) as f32;
            }
        } }
    }
}
fn tri(g: &[f32], n: usize, p: [f64; 3]) -> f64 {
    let q = p.map(|v| (v * n as f64 - 0.5).clamp(0.0, n as f64 - 1.001));
    let i = q.map(|v| v as usize);
    let f = [0, 1, 2].map(|a| q[a] - i[a] as f64);
    let at = |a: usize, b: usize, c: usize| g[((i[0] + a) * n + i[1] + b) * n + i[2] + c] as f64;
    let face = |c: usize| (at(0, 0, c) * (1.0 - f[0]) + at(1, 0, c) * f[0]) * (1.0 - f[1]) + (at(0, 1, c) * (1.0 - f[0]) + at(1, 1, c) * f[0]) * f[1];
    face(0) * (1.0 - f[2]) + face(1) * f[2]
}
/// A source in the block: its place, the cloud round it (core), the finer threads (det: strength and scale), and the seed of these.
pub struct Site { pub src: [f64; 3], pub core: [f64; 5], pub det: [f64; 2], pub seed: i64 }
/// Density with threads and clumps finer than the block's cells.
pub fn gas(g: &[f32], n: usize, p: [f64; 3], s: &Site, octaves: f64) -> f64 {
    let mut d = tri(g, n, p);
    let c = &s.core;
    if c[0] > 0.0 {
        let r = (0..3).map(|a| (p[a] - s.src[a]).powi(2)).sum::<f64>().sqrt();
        d += c[0] / (1.0 + (r / c[1]).powi(2)).powf(c[2]);
        if c[3] > 0.0 { d *= 1.0 - 0.85 * (-(r / c[3]).powi(6)).exp(); d += c[4] * (-((r - c[3]) / (0.10 * c[3])).powi(2)).exp(); }
    }
    if s.det[0] > 0.0 {
        let k = s.det[1];
        let v = fbm(p[0] * k, p[1] * k, p[2] * k, s.seed, octaves, 0.60);
        let t = ridge(p[0] * k * 1.6, p[1] * k * 1.6, p[2] * k * 1.6, s.seed + 30, octaves, 0.62);
        d *= (s.det[0] * v - 0.5 * s.det[0].powi(2)).exp() * (0.45 + 2.2 * t * t);
    }
    d
}
/// Radius, box units, that the light reaches in each direction: photons made against atoms met and recombinations on the way. `l`: cm across the box, `q`: photons a second, `t`: seconds.
#[allow(clippy::too_many_arguments)]
pub fn fronts(g: &[f32], n: usize, s: &Site, n0: f64, l: f64, q: f64, t: f64, clump: f64, na: usize, nb: usize, rows: std::ops::Range<usize>, axis: [f64; 3], cosb: f64) -> Vec<f32> {
    let mut out = vec![0f32; rows.len() * nb];
    for (row, a) in rows.enumerate() {
        let mu = 1.0 - 2.0 * (a as f64 + 0.5) / na as f64;
        let sn = (1.0 - mu * mu).sqrt();
        for b in 0..nb {
            let p = 2.0 * PI * (b as f64 + 0.5) / nb as f64;
            let d = [sn * p.cos(), sn * p.sin(), mu];
            if cosb < 1.0 && (0..3).map(|i| d[i] * axis[i]).sum::<f64>().abs() < cosb { continue; }
            let (mut left, mut r, dr) = (q * t / (4.0 * PI), 0.0, 0.9 / 700.0);
            while r < 0.9 && left > 0.0 {
                r += dr;
                let x = [0, 1, 2].map(|i| s.src[i] + r * d[i]);
                if x.iter().any(|v| *v < 0.0 || *v > 1.0) { r = 2.0; break; }
                let m = n0 * gas(g, n, x, s, 2.0);
                left -= m * (1.0 + clump * m * ALPHA_B * t) * r * r * dr * l.powi(3);
            }
            out[row * nb + b] = r as f32;
        }
    }
    out
}

/// Growth at which each cell of a box of linear density today lies in a bubble of clear gas (gas.py bubble_growth). `radii`; `need`: for each, the density asked for at each of `growth` (thresholds of the old program); `clock`: raw and true.
pub fn cleared(delta: &[f32], n: [usize; 3], h: f64, radii: &[f64], need: &[f64], growth: &[f64], clock: (&[f64], &[f64])) -> Vec<f32> {
    // the old transform takes any length; this one repeats the box only where its length has no other factors
    assert!(n.iter().all(|&m| fast_len(m) == m), "sides of twos, threes and fives");
    let mut f = Volume::new(n); f.re.copy_from_slice(delta); f.forward();
    let mut out = vec![f32::INFINITY; delta.len()];
    let wave = |i: usize, n: usize| { let j = if 2 * i < n { i as f64 } else { i as f64 - n as f64 }; 2.0 * PI * j / (n as f64 * h) };
    let steps = growth.len();
    for (q, &r) in radii.iter().enumerate() {
        if r < 0.8 * h { continue; }
        let mut v = f.clone();
        for i in 0..n[0] { for j in 0..n[1] { for l in 0..n[2] {
            let x = ((wave(i, n[0]).powi(2) + wave(j, n[1]).powi(2) + wave(l, n[2]).powi(2)).sqrt() * r).max(1e-4);
            let w = if x < 0.02 { 1.0 - x * x / 10.0 } else { 3.0 * (x.sin() - x * x.cos()) / (x * x * x) } as f32;
            let o = (i * n[1] + j) * n[2] + l; v.re[o] *= w; v.im[o] *= w;
        } } }
        v.back();
        let need = &need[q * steps..(q + 1) * steps];
        for (o, d) in out.iter_mut().zip(&v.re) { *o = o.min(crate::table::interp(*d as f64, need, growth) as f32); }
    }
    for o in out.iter_mut() { *o = crate::table::interp(*o as f64, clock.0, clock.1) as f32; }
    out
}
