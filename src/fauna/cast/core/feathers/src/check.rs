//! Measures of a laid coat.
use crate::{lie::*, m::*};
/// Of all places where one feather lies over another, the share where the order of the pair is the wrong way round
/// for that pair (they have cut through each other), and the mean depth of the cut.
pub fn crossings(sheets: &[Sheet], half: &[f32]) -> (f32, f32) {
    let mid: Vec<(V, f32)> = sheets.iter().map(|s| { let c = s.at(0.5, 0.0).0; let r = (s.at(0.0, 0.0).0 - s.at(1.0, 0.0).0).len() * 0.5; (c, r) }).collect();
    let (mut all, mut bad, mut deep) = (0u64, 0u64, 0.0f64);
    for i in 0..sheets.len() { for j in i + 1..sheets.len() {
        if (mid[i].0 - mid[j].0).len() > mid[i].1 + mid[j].1 + half[i] + half[j] { continue; }
        let (mut up, mut down) = (vec![], vec![]);
        // points of i seen in the measure of j
        let b = &sheets[j];
        for a in 1..=9 { for y in -2..=2 {
            let (p, _) = sheets[i].at(a as f32 / 10.0, y as f32 * 0.38);
            let mut best = (1e9f32, 0.0f32, 0.0f32);
            for k in 0..=12 { for l in -4..=4 { let (u, v) = (k as f32 / 12.0, l as f32 / 4.0); let d = (b.at(u, v).0 - p).len(); if d < best.0 { best = (d, u, v); } } }
            let (mut u, mut v) = (best.1, best.2);
            let mut gap = 0.0;
            for _ in 0..3 {
                let (q, n) = b.at(u, v); let e = 0.02;
                let (du, dv) = ((b.at(u + e, v).0 - q) * (1.0 / e), (b.at(u, v + e).0 - q) * (1.0 / e));
                let w = p - q; u += w.dot(du) / du.dot(du).max(1e-20); v += w.dot(dv) / dv.dot(dv).max(1e-20); gap = w.dot(n);
            }
            if u < 0.05 || u > 1.0 || v.abs() > 0.85 || gap.abs() > half[i] * 1.5 { continue; }
            if gap >= 0.0 { up.push(gap) } else { down.push(-gap) }
        } }
        all += (up.len() + down.len()) as u64;
        let few = if up.len() < down.len() { &up } else { &down };
        bad += few.len() as u64; deep += few.iter().map(|x| *x as f64).sum::<f64>();
    } }
    (bad as f32 / all.max(1) as f32, (deep / bad.max(1) as f64) as f32)
}
