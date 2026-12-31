use crate::{contact::*, vector::*, noise::*, scene::*, stone::*};
pub use glacial::valley::*;
pub fn kinds() -> Kinds { Kinds { round: 0.0, tone: vec![(0.86, V(0.30, 0.282, 0.25)), (0.14, V(0.17, 0.16, 0.145))], far: 2600.0, ochre: 1.0, seed: 0 } }
pub fn things(v: &Valley, full: f32, hfov: f32) -> (Build, Bank) { let mut b = Build::default(); let bank = Bank::new(&stones(&|x, y, f| v.at(x, y, f), &kinds(), &mut b, full, hfov), (0.0, -1.0)); tussocks(v, &mut b, hfov); (b, bank) }
/// How the stones of a place are: worn round 0..1, colours by share, and how far out they are drawn.
pub struct Kinds { pub round: f32, pub tone: Vec<(f32, V)>, pub far: f32, pub ochre: f32, pub seed: u32 }
pub fn stones(at: &(dyn Fn(f32, f32, f32) -> Spot + Sync), kinds: &Kinds, b: &mut Build, px: f32, hfov: f32) -> Vec<Lie> {
    let lib = library(kinds, b);
    lay_within(at, kinds, &lib, b, px, hfov, &EVERYWHERE)
}
/// The stones a place has to lay, by how fine they are cut: the mesh, and points enough to find the foot of one.
pub type Library = Vec<Vec<(u32, Vec<V>)>>;
/// The ground asked for, m, and the thinnest and thickest stones of it. Every stone comes from its own cell, so a part of the ground has the stones the whole has there.
pub struct Within { pub x: (f32, f32), pub y: (f32, f32), pub thick: (f32, f32) }
pub const EVERYWHERE: Within = Within { x: (-1e9, 1e9), y: (-1e9, 1e9), thick: (0.0, 1e9) };
/// A stone reaches less than this from its middle, over the width of its cell's size.
const REACH: f32 = 1.5;
pub fn library(kinds: &Kinds, b: &mut Build) -> Library {
    let sizes = [120usize, 40, 14, 6, 3]; let mut lib = vec![]; for (li, n) in sizes.iter().enumerate() { let raw = par([14, 24, 40, 40, 40][li], |i| { let h = hash(i as i32, li as i32, 3, 9); stone(h ^ kinds.seed, (0.55 + 0.4 * bit(h, 1), if bit(h, 4) < 0.4 { 0.14 + 0.18 * bit(h, 2) } else { 0.36 + 0.38 * bit(h, 2) }), if kinds.round > 0.0 { sat(kinds.round * (0.6 + 0.8 * bit(h, 3))) } else { 0.05 + 0.1 * bit(h, 3) }, *n, [0.25, 0.6, 1.0, 1.0, 1.0][li]) }); let mut ids = vec![]; for r in raw { let p: Vec<V> = r.pos.iter().step_by(3).cloned().collect(); ids.push((b.add(r), p)); } lib.push(ids); }
    lib
}
pub fn lay_within(at: &(dyn Fn(f32, f32, f32) -> Spot + Sync), kinds: &Kinds, lib: &Library, b: &mut Build, px: f32, hfov: f32, w: &Within) -> Vec<Lie> {
    let mut lies = vec![];
    let mut d = 6.5f32; let mut cl = 0; while d > 0.006 { let far = (d / (1.1 * px)).min(kinds.far); let g = d * 2.0; let n = (far / g).ceil() as i32; let near = 3.0f32; let half = hfov * 0.58; let dd = d; let c0 = cl;
        if dd * 1.32 < w.thick.0 || dd * 0.72 > w.thick.1 { d *= 0.62; cl += 1; continue; }
        let m = REACH * dd; let cell = |v: f32| (v / g).floor().clamp(-1e6, 1e6) as i32;
        let (i0, i1) = (cell(w.x.0 - m), cell(w.x.1 + m)); let (j0, j1) = (cell(w.y.0 - m + 6.0).max(0), cell(w.y.1 + m + 6.0).min(n));
        let rows = par((j1 - j0 + 1).max(0) as usize, |j| { let j = j + j0 as usize; let mut o = vec![]; let y0 = j as f32 * g; let w = ((y0 + g) * half.tan() + 12.0).min(far); let m = (w / g).ceil() as i32; for i in (-m).max(i0)..=m.min(i1) { let h = hash(i, j as i32, c0, 77); let x = (i as f32 + bit(h, 1)) * g; let y = y0 + bit(h, 2) * g - 6.0; let r = (x * x + y * y).sqrt(); if r > far || r < near.min(8.0 * dd).max(1.2).max(if dd > 0.5 { 9.0 + 4.0 * dd } else { 0.0 }) { continue; } let q = bit(h, 3); if q > 0.8 { continue; } let s = at(x, y, dd * 0.5); 
                let l = (dd / s.mid).ln(); let sh = s.rub.max(0.0) * 0.30 * if l > 0.0 { (-l * 1.15).exp() } else { (l * 0.16).exp() }; if q > sh * 4.0 / 0.55 { continue; }
                let e = dd * 0.7; let gx = at(x + e, y, dd * 0.5).z - at(x - e, y, dd * 0.5).z; let gy = at(x, y + e, dd * 0.5).z - at(x, y - e, dd * 0.5).z; let nn = V(-gx, -gy, 2.0 * e).unit(); let t = V(0.22 * bell(h, 6), 0.22 * bell(h, 7), 0.0); let nn = (nn + t).unit(); let size = dd * (0.72 + 0.6 * bit(h, 8)); let on = size / (r * px); let li = if on > 90.0 { 0 } else if on > 28.0 { 1 } else if on > 7.0 { 2 } else if on > 3.5 { 3 } else { 4 };
                o.push((V(x, y, s.z), nn, bit(h, 9) * 6.2832, size, li, h, s.snow)); } o });
        for (at, n, a, size, li, h, _sn) in rows.into_iter().flatten() { let k = (bit(h, 10) * lib[li].len() as f32) as usize; let m = stand(at, n, a, V::all(size)); let (id, pts) = &lib[li][k]; let lo = foot(pts, &m) - at.2; let tall = -2.0 * lo; let sink = tall * (0.10 + 0.40 * bit(h, 11).powf(1.3)); let mut m = m; m.0[11] = at.2 - lo - sink; let t = 1.0 + 0.16 * bell(h, 12); let oc = sat(0.10 + 0.9 * gn(V(at.0 / 9.0, at.1 / 9.0, 0.5), 91) + 0.5 * gn(V(at.0 / 2.7, at.1 / 2.7, 0.5), 92) - 0.12); let u = bit(h, 13); let c = if u < oc * kinds.ochre { V(0.40, 0.30, 0.20) } else { let mut w = bit(h, 14); let mut c = kinds.tone[0].1; for (p, q) in &kinds.tone { c = *q; if w < *p { break; } w -= p; } c }; if size > 0.07 && at.0.hypot(at.1) < 70.0 { lies.push(Lie { x: at.0, y: at.1, r: size * 0.42, tall: tall - sink, h }); } b.put(*id, m, c * (2.0 * t)); }
        d *= 0.62; cl += 1; }
    lies
}
fn tussocks(v: &Valley, b: &mut Build, hfov: f32) { let kind: Vec<u32> = (0..7).map(|i| b.add(crate::plant::tuft(i, 46))).collect(); let g = 0.24f32; let far = 85.0f32; let put = par((far / g) as usize, |j| { let y = 2.0 + j as f32 * g; let m = ((y * (hfov * 0.54).tan() + 1.0) / g) as i32; let mut o = vec![]; for i in -m..=m { let h = hash(i, j as i32, 6, 811); let (x, y) = ((i as f32 + bit(h, 1)) * g, y + g * bit(h, 2)); let r = x.hypot(y); if r > far || bit(h, 3) > 0.62 * smooth(far, 0.55 * far, r) { continue; } let s = v.at(x, y, 0.06); if bit(h, 4) > s.turf * 1.1 - 0.15 { continue; } let q = (0.10 + 0.14 * bit(h, 5).powi(2)) * (0.6 + 0.6 * s.turf); let c = mix(V(0.215, 0.165, 0.082), V(0.085, 0.098, 0.030), sat(0.35 + 0.8 * gn(V(x / 5.0, y / 5.0, 0.5), 812) + 0.35 * bell(h, 6))) * (2.0 * (1.0 + 0.15 * bell(h, 7))); o.push((V(x, y, s.z - 0.008), bit(h, 8) * 6.28, q, c, (bit(h, 9) * 7.0) as usize)); } o }); for (p, a, q, c, k) in put.into_iter().flatten() { b.put(kind[k], stand(p, V(0.0, 0.0, 1.0), a, V::all(q)), c); } }
#[cfg(test)] mod tests { use super::*;
    #[test] fn ground_has_no_step() { let v = Valley::new(); let mut worst = 0.0f32; for k in 0..40 { let x = -300.0 + 14.0 * k as f32; let mut last = v.soft(x, 60.0).0; for i in 1..2400 { let z = v.soft(x, 60.0 + i as f32 * 0.5).0; if (z - last).abs() > 0.7 { println!("step {:.2} at {x} {}", z - last, 60.0 + i as f32 * 0.5); } worst = worst.max((z - last).abs()); last = z; } } assert!(worst < 0.8, "largest step in half a metre: {worst} m"); }
}
