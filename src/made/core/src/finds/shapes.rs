//! Shapes the shared mesh maker has not: sheets by formula, horns, lumps, shells. Each takes numbers, none makes only one thing.
use super::{math::*, mats::K, mesh::*};
/// A sheet from a formula over the unit square; uv in units of length along the first row and column.
pub fn sheet(m: &mut Mesh, nu: usize, nv: usize, f: &dyn Fn(f64, f64) -> V, k: K) {
    let p: Vec<V> = (0..=nv).flat_map(|j| (0..=nu).map(move |i| (i, j))).map(|(i, j)| f(i as f64 / nu as f64, j as f64 / nv as f64)).collect(); let w = nu + 1; let at = |i: usize, j: usize| p[j * w + i];
    let shut_u = (0..=nv).all(|j| (at(0, j) - at(nu, j)).len() < 1e-9);
    let nn: Vec<V> = (0..p.len()).map(|q| { let (i, j) = (q % w, q / w); let (l, r) = if shut_u { (if i == 0 { nu - 1 } else { i - 1 }, if i == nu { 1 } else { i + 1 }) } else { (i.max(1) - 1, (i + 1).min(nu)) }; let a = at(r, j) - at(l, j); let b = at(i, (j + 1).min(nv)) - at(i, j.max(1) - 1); a.cross(b).norm() }).collect();
    let mut ul = vec![0.0; w]; for i in 0..nu { ul[i + 1] = ul[i] + (at(i + 1, nv / 2) - at(i, nv / 2)).len() } let mut vl = vec![0.0; nv + 1]; for j in 0..nv { vl[j + 1] = vl[j] + (at(nu / 3, j + 1) - at(nu / 3, j)).len() }
    for j in 0..nv { for i in 0..nu { let q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; m.quadn(q.map(|c| at(c.0, c.1)), q.map(|c| nn[c.1 * w + c.0]), q.map(|c| (ul[c.0], vl[c.1])), k) } }
}
/// A lump: distance from the middle by direction.
pub fn lump(m: &mut Mesh, n: usize, f: &dyn Fn(V) -> f64, k: K) { sheet(m, 2 * n, n, &|a, b| { let (t, u) = (PI * (1.0 - b), TAU * if a >= 1.0 { 0.0 } else { a }); let d = v(t.sin() * u.cos(), t.sin() * u.sin(), t.cos()); let d = if b <= 0.0 { v(0., 0., -1.) } else if b >= 1.0 { v(0., 0., 1.) } else { d }; d * f(d) }, k) }
/// A smooth tube of changing width along a line of points.
pub fn horn(m: &mut Mesh, p: &[V], r: &dyn Fn(f64) -> f64, seg: usize, k: K) {
    let n = p.len(); if n < 2 { return } let mut fr: Vec<(V, V)> = vec![]; let mut x = frame((p[1] - p[0]).norm()).0; for i in 0..n { let d = (p[(i + 1).min(n - 1)] - p[i.max(1) - 1]).norm(); x = (x - d * x.dot(d)).norm(); fr.push((x, d.cross(x))) }
    sheet(m, seg, n - 1, &|a, b| { let i = ((b * (n - 1) as f64).round() as usize).min(n - 1); let t = if a >= 1.0 { 0.0 } else { a * TAU }; p[i] + (fr[i].0 * t.cos() + fr[i].1 * t.sin()) * r(b) }, k)
}
/// Smooth line through points.
pub fn bend(c: &[V], n: usize) -> Vec<V> { let g = |i: i64| c[i.clamp(0, c.len() as i64 - 1) as usize]; (0..=n).map(|j| { let u = j as f64 / n as f64 * (c.len() - 1) as f64; let i = (u.floor() as i64).min(c.len() as i64 - 2); let t = u - i as f64; let (a, b, d, e) = (g(i - 1), g(i), g(i + 1), g(i + 2)); (b * 2.0 + (d - a) * t + (a * 2.0 - b * 5.0 + d * 4.0 - e) * (t * t) + (b * 3.0 - a - d * 3.0 + e) * (t * t * t)) * 0.5 }).collect() }
/// Bowls on a ball, in shares of its radius.
pub fn pits(d: V, first: f64, steps: u32, s: u32) -> f64 { let (mut h, mut k, mut a) = (0.0, first, 1.0 / first); for i in 0..steps { let (e, _, id) = cells(d * k, s + i); let r = 0.16 + 0.30 * ((id >> 8 & 255) as f64 / 255.0).powi(2); let old = (id >> 17 & 255) as f64 / 255.0; let x = e / r; if x < 1.7 { h += a * r * 0.42 * (1.0 - 0.75 * old) * if x < 1.0 { x * x * 1.2 - 0.95 } else { 0.25 * (1.0 - (x - 1.0) / 0.7).powi(2) } } k *= 2.1; a /= 2.1 } h }
const Z: V = V(0., 0., 1.);
/// A snail, foot along +x, about one unit long: a coiled shell that widens by the same share each turn, and a soft foot with four horns.
pub fn snail(shell: K, flesh: K, turns: f64) -> Mesh {
    let mut m = Mesh::new(); let n = 160; let grow: f64 = 2.6; let p: Vec<V> = (0..=n).map(|i| { let a = turns * TAU * i as f64 / n as f64; let r = 0.21 * grow.powf((a - turns * TAU) / TAU); v(-0.05 - r * a.cos() * 1.0, 0.10 * (1.0 - r / 0.21), 0.30 + r * a.sin()) }).collect(); horn(&mut m, &p, &|t| 0.150 * grow.powf(turns * (t - 1.0)), 24, shell);
    lump(&mut m, 40, &|d| { let q = v(d.0 / 0.52, d.1 / (0.13 - 0.05 * d.0.min(0.0).abs()), d.2 / 0.10); 1.0 / q.len() }, flesh); let neck = bend(&[v(0.22, 0., 0.02), v(0.42, 0., 0.08), v(0.55, 0., 0.14)], 10); horn(&mut m, &neck, &|t| 0.085 * (1.0 - 0.25 * t), 14, flesh); m.ball(&T::at(v(0.55, 0., 0.14)), 0.066, 16, flesh);
    for sg in [-1.0, 1.0] { let e = v(0.70, sg * 0.10, 0.34); horn(&mut m, &bend(&[v(0.56, sg * 0.03, 0.18), v(0.62, sg * 0.06, 0.27), e], 8), &|t| 0.016 * (1.0 - 0.4 * t), 8, flesh); m.ball(&T::at(e), 0.020, 10, flesh); m.rod(v(0.59, sg * 0.03, 0.12), v(0.68, sg * 0.05, 0.08), 0.010, 6, flesh) } m
}
