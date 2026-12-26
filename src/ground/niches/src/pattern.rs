//! Neighbours. Help near by and want further off (Rietkerk's "scale-dependent feedback") gather an even share into spots, bands, islands or pools. One operator; the causes differ:
//! dry ground: plants let water in under themselves and draw it from round about; high wind: trees shelter trees; bog: moss that stands higher grows faster and water ponds beside it.
use crate::{m::*, shape::*};
/// `m`: share before; `a`: how strong the feedback is, 0..1, cell by cell; `near`, `far`: reach of help and of want, m. `drift`: bands lie across this way (downhill water, wind). The mean over some 3 `far` stays what it was.
pub fn gather(m: &Map, a: &[f32], near: f32, far: f32, drift: Option<(&[f32], &[f32], f32)>, seed: u32) -> Map {
    if near < m.dx * 0.9 || a.iter().all(|x| *x < 0.02) { return m.clone() } let nn = m.v.len(); let logit = |x: f32| { let x = x.clamp(0.004, 0.996); ln(x / (1.0 - x)) };
    let mut u: Vec<f32> = (0..nn).map(|k| { let (x, y) = m.xy(k); let z = crate::noise::noise([x / far as f64 * 1.7, y / far as f64 * 1.7, 3.7], seed) + 0.7 * crate::noise::noise([x / near as f64 * 0.7, y / near as f64 * 0.7, 8.1], seed + 1); 1.0 / (1.0 + exp(-(logit(m.v[k]) + 2.4 * z * a[k]))) }).collect();
    let mut bias = vec![0f32; nn];
    for _ in 0..9 { let s = m.like(u.clone()).blur(near); let l = m.like(u.clone()).blur(far); let help: Vec<f32> = if let Some((gx, gy, push)) = &drift { (0..nn).map(|k| { let g = (gx[k] * gx[k] + gy[k] * gy[k]).sqrt(); if g < 1e-4 { return s.v[k] } let (x, y) = m.xy(k); let d = (*push * smooth(0.004, 0.03, g)) as f64; 0.45 * s.v[k] + 0.55 * s.at(x + (gx[k] / g) as f64 * d, y + (gy[k] / g) as f64 * d) }).collect() } else { s.v };
        let mut next: Vec<f32> = (0..nn).map(|k| { let g = 13.0 * a[k] * (help[k] - l.v[k]); 1.0 / (1.0 + exp(-(logit(m.v[k]) + g + bias[k]).clamp(-14.0, 14.0))) }).collect(); let have = m.like(next.clone()).blur(far * 1.5); let want = m.like(m.v.clone()).blur(far * 1.5); for k in 0..nn { bias[k] += 0.9 * (logit(want.v[k]) - logit(have.v[k])); next[k] = mix(m.v[k], next[k], (a[k] * 3.0).min(1.0)) } u = next }
    // what the last round is still off by is put right in place
    let have = m.like(u.clone()).blur(far * 2.0); let want = m.like(m.v.clone()).blur(far * 2.0); for k in 0..nn { let (h, w) = (have.v[k].clamp(1e-3, 0.999), want.v[k]); u[k] = if w <= h { u[k] * w / h } else { 1.0 - (1.0 - u[k]) * (1.0 - w).max(0.0) / (1.0 - h) } } m.like(u)
}
